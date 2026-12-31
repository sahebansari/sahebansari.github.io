---
layout: post
category: ASP.NET
title: "Securing an ASP.NET Core MCP Server: API Keys, Rate Limits, and Tool Validation"
seoTitle: "Securing an ASP.NET Core MCP Server"
author: Saheb Ansari
authorRole: Technical Architect
date: 2026-12-31
series: "MCP in .NET"
seriesOrder: 2
excerpt: "Harden an ASP.NET Core MCP server with hashed API keys, per-client rate limiting, strict tool input validation, and structured audit logging."
mermaid: true
---

In [Building an MCP Server in .NET for Your Existing API](/posts/building-mcp-server-dotnet-existing-api/), we wrapped an existing `InventoryApi` behind an ASP.NET Core MCP server (`InventoryMcpServer`) with a single `GetProduct` tool. That works nicely on `localhost`, where you are the only caller.

Once you deploy an MCP server for a team, a CI runner, or an internal AI host, the threat model changes immediately. An AI assistant does not behave like a human clicking through a UI:

- It can retry a failing tool call in a tight loop.
- It can pass malformed, oversized, or prompt-injected arguments straight from untrusted text.
- A shared or leaked client credential can quietly expose every tool you registered.

In this post, we harden that same `InventoryMcpServer` in four concrete layers: **API key authentication with key rotation**, **per-client rate limiting**, **strict tool input validation with safe error handling**, and **structured audit logging**.

## Request Pipeline at a Glance

```mermaid
flowchart LR
    Host["MCP Client / AI Host"]
    HTTPS["1. HTTPS<br/>(TLS 1.2 / 1.3)"]
    Auth["2. API Key Auth<br/>(SHA-256 + FixedTimeEquals)"]
    Rate["3. Rate Limiter<br/>(Per client or IP)"]
    Authz["4. Authorization<br/>(Policy check)"]
    Tool["5. Tool Validation<br/>(Regex, bounds, scopes)"]
    Audit["Audit Log<br/>(Client, tool, outcome)"]
    API["Existing Inventory API"]

    Host --> HTTPS --> Auth --> Rate --> Authz --> Tool --> API
    Tool -.-> Audit
    Authz -.->|"401 / 403"| Host
    Rate -.->|"429 + Retry-After"| Host

    style Host fill:#eef2ff,stroke:#4f46e5,color:#312e81
    style HTTPS fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style Auth fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style Rate fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style Authz fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style Tool fill:#ecfeff,stroke:#0891b2,color:#164e63
    style Audit fill:#ecfdf5,stroke:#059669,color:#064e3b
    style API fill:#ecfeff,stroke:#0891b2,color:#164e63
```

The middleware order matters:

1. **HTTPS first**, because API keys are reusable secrets sent on every request. (See [Making Your Web API TLS 1.2 and TLS 1.3 Ready](/posts/tls-1-2-security-web-api/) for transport defaults.)
2. **Authentication before rate limiting**, so valid callers get their own per-client quota instead of sharing one global bucket.
3. **Rate limiting before authorization**, so unauthenticated callers brute-forcing keys hit a tight IP-based limit.
4. **Authorization before MCP dispatch**, so unauthorized callers never reach a tool body.
5. **Validation inside every tool**, because tool descriptions guide a model—they do not enforce security.

> **When to use API keys vs OAuth/OIDC.** API keys identify a *client application* (such as a server-side agent or internal automation host), not an end user. For public MCP servers or user-scoped data, use OAuth 2.1 / OpenID Connect and enforce per-user permissions. The pattern below works best for internal, server-to-server MCP gateways.

## Layer 1: API Key Authentication with Safe Comparison and Rotation

A naive API key handler compares a header string against a single hardcoded secret with `==`. That creates three problems:

1. A forgotten configuration value can accidentally fall back to a default key.
2. Comparing plaintext secrets leaves raw keys sitting in config files and logs.
3. Supporting only one key makes rotation painful—you either break callers or skip rotating keys.

Instead, store **SHA-256 hashes** of named keys in configuration so you can identify callers in logs, assign scopes, and keep two keys active during rotation. For the broader multi-scheme setup, see [Implementing Key-Based and Basic Authentication in the same ASP.NET Core 10 Project](/posts/key-based-basic-authentication-aspnet-core-9/).

Create `InventoryMcpServer/Security/ApiKeyAuthenticationHandler.cs`:

```csharp
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace InventoryMcpServer.Security;

public sealed class ApiKeyClientOptions
{
    public string Name { get; set; } = "";
    public string KeyHashHex { get; set; } = "";
    public string[] Scopes { get; set; } = [];
    public bool Enabled { get; set; } = true;
}

public sealed class ApiKeyAuthenticationOptions : AuthenticationSchemeOptions
{
    public const string SchemeName = "ApiKey";
    public string HeaderName { get; set; } = "X-Api-Key";
    public List<ApiKeyClientOptions> Clients { get; set; } = [];

    public override void Validate()
    {
        if (Clients.Count == 0 || !Clients.Any(c => c.Enabled))
        {
            throw new InvalidOperationException(
                "At least one enabled client must be configured under Authentication:ApiKey:Clients.");
        }

        foreach (var client in Clients)
        {
            if (string.IsNullOrWhiteSpace(client.Name))
                throw new InvalidOperationException("Every API key client must define a Name.");

            if (client.KeyHashHex.Length != 64 || !TryDecodeHex(client.KeyHashHex, out _))
                throw new InvalidOperationException(
                    $"Client '{client.Name}' must define a valid 64-character SHA-256 KeyHashHex.");
        }
    }

    internal static bool TryDecodeHex(string hex, out byte[] bytes)
    {
        try
        {
            bytes = Convert.FromHexString(hex);
            return true;
        }
        catch (FormatException)
        {
            bytes = [];
            return false;
        }
    }
}

public sealed class ApiKeyAuthenticationHandler(
    IOptionsMonitor<ApiKeyAuthenticationOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder)
    : AuthenticationHandler<ApiKeyAuthenticationOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(Options.HeaderName, out var headerValues) ||
            headerValues.Count != 1)
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        var suppliedKey = headerValues[0];
        if (string.IsNullOrWhiteSpace(suppliedKey))
        {
            return Task.FromResult(AuthenticateResult.Fail("API key header is empty."));
        }

        var suppliedHash = SHA256.HashData(Encoding.UTF8.GetBytes(suppliedKey));
        ApiKeyClientOptions? matched = null;

        // Check every enabled client with a constant-time hash comparison
        // so neither key length nor match position leaks through timing.
        foreach (var client in Options.Clients)
        {
            if (!client.Enabled) continue;

            if (!ApiKeyAuthenticationOptions.TryDecodeHex(client.KeyHashHex, out var expectedHash))
                continue;

            if (CryptographicOperations.FixedTimeEquals(suppliedHash, expectedHash))
            {
                matched = client;
            }
        }

        if (matched is null)
        {
            return Task.FromResult(AuthenticateResult.Fail("Invalid API key."));
        }

        var claims = new List<Claim>
        {
            new(ClaimTypes.Name, matched.Name)
        };

        foreach (var scope in matched.Scopes)
        {
            claims.Add(new Claim("scope", scope));
        }

        var identity = new ClaimsIdentity(claims, Scheme.Name);
        var principal = new ClaimsPrincipal(identity);
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name)));
    }
}
```

### Generate and Configure Key Hashes

For a real secret (at least 32 random bytes, URL-safe), store only its SHA-256 hex digest in configuration:

```powershell
# PowerShell: generate a random key and print its SHA-256 hash
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
$key = [Convert]::ToBase64String($bytes)
$hashBytes = [System.Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($key))
$hashHex = ([BitConverter]::ToString($hashBytes)).Replace("-", "").ToLowerInvariant()

"API key (give to client once): $key"
"SHA-256 hash (store on server): $hashHex"
```

Keep configuration in environment variables, Azure Key Vault, or User Secrets during development—never commit keys or production config:

```json
{
  "Authentication": {
    "ApiKey": {
      "HeaderName": "X-Api-Key",
      "Clients": [
        {
          "Name": "copilot-support-agent",
          "KeyHashHex": "<64-char-sha256-hex>",
          "Scopes": [ "inventory:read" ],
          "Enabled": true
        }
      ]
    }
  }
}
```

When rotating a key, add a second entry with the new hash (for example `copilot-support-agent-v2`), switch the client over, and then remove or disable the old entry. Zero downtime, and every request still maps cleanly to a client name in your logs.

## Layer 2: Per-Client Rate Limiting

AI hosts often burst several tool calls in parallel or retry automatically after a timeout. Without rate limiting, a single misbehaving prompt can saturate both your MCP server and the upstream `InventoryApi`.

ASP.NET Core ships a built-in rate limiter in `Microsoft.AspNetCore.RateLimiting` and `System.Threading.RateLimiting`—no extra package needed. The trick is partitioning properly:

- **Authenticated callers** get their own token bucket keyed by `client:<Name>`.
- **Unauthenticated callers** get a much stricter fixed window keyed by `ip:<RemoteIp>` to slow down key guessing.

Also return `429 Too Many Requests` with a `Retry-After` header and a plain JSON body instead of an HTML error page.

```csharp
using System.Threading.RateLimiting;
using InventoryMcpServer.Security;
using Microsoft.AspNetCore.RateLimiting;
using ModelContextProtocol.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services
    .AddAuthentication(ApiKeyAuthenticationOptions.SchemeName)
    .AddScheme<ApiKeyAuthenticationOptions, ApiKeyAuthenticationHandler>(
        ApiKeyAuthenticationOptions.SchemeName,
        options => builder.Configuration.GetSection("Authentication:ApiKey").Bind(options));

builder.Services.AddAuthorizationBuilder()
    .AddPolicy("McpClient", policy => policy
        .AddAuthenticationSchemes(ApiKeyAuthenticationOptions.SchemeName)
        .RequireAuthenticatedUser());

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    options.OnRejected = async (context, cancellationToken) =>
    {
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter =
                Math.Ceiling(retryAfter.TotalSeconds).ToString("F0");
        }

        await context.HttpContext.Response.WriteAsJsonAsync(new
        {
            error = "Too many requests. Please wait before retrying."
        }, cancellationToken);
    };

    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(httpContext =>
    {
        var clientName = httpContext.User.Identity?.IsAuthenticated == true
            ? httpContext.User.Identity.Name
            : null;

        if (!string.IsNullOrWhiteSpace(clientName))
        {
            return RateLimitPartition.GetTokenBucketLimiter(
                partitionKey: $"client:{clientName}",
                factory: _ => new TokenBucketRateLimiterOptions
                {
                    TokenLimit = 30,
                    TokensPerPeriod = 30,
                    ReplenishmentPeriod = TimeSpan.FromMinutes(1),
                    QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                    QueueLimit = 0,
                    AutoReplenishment = true
                });
        }

        var ip = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"ip:{ip}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });
});

builder.Services
    .AddMcpServer()
    .WithHttpTransport(options =>
    {
        options.SessionMode = HttpServerSessionMode.Stateless;
    })
    .WithToolsFromAssembly();

builder.Services.AddHttpContextAccessor();

builder.Services.AddHttpClient("InventoryApi", client =>
{
    var baseUrl = builder.Configuration["InventoryApi:BaseUrl"]
        ?? throw new InvalidOperationException("InventoryApi:BaseUrl is not configured.");

    client.BaseAddress = new Uri(baseUrl);
    client.Timeout = TimeSpan.FromSeconds(10);

    var upstreamKey = builder.Configuration["InventoryApi:ApiKey"];
    if (!string.IsNullOrWhiteSpace(upstreamKey))
    {
        client.DefaultRequestHeaders.Add("X-Api-Key", upstreamKey);
    }
});

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

app.MapMcp().RequireAuthorization("McpClient");

app.Run();
```

Notice two subtle production details:

- **`QueueLimit = 0`** rejects bursts immediately with `429` instead of holding open HTTP connections and piling up memory under load.
- **Behind a reverse proxy** (Azure App Service, Nginx, Cloudflare, Kubernetes Ingress), configure `ForwardedHeadersOptions` with your known proxy addresses; otherwise `RemoteIpAddress` is the proxy's IP for every unauthenticated caller.
- **Per-instance memory:** the built-in limiter keeps counters in memory. If you scale `InventoryMcpServer` across multiple instances, either enforce an outer limit at your API gateway or back your limiter with a shared store such as Redis.

## Layer 3: Strict Tool Input Validation and Safe Outputs

Even with authentication and rate limits in place, an authorized AI host can still pass bad arguments—either by hallucinating an ID format or by forwarding prompt-injected text from an email, ticket, or document.

Treat every MCP tool argument like untrusted public input:

| Threat | Defense |
| --- | --- |
| Path traversal or weird characters in IDs (`../admin`, `%00`) | Allow-list with a compiled regex, *and* still call `Uri.EscapeDataString` |
| Unbounded list queries (`limit = 100000`) | Clamp or reject anything outside an explicit min/max range |
| Privileged action invoked by a read-only agent | Check explicit scopes (`inventory:read` vs `inventory:write`) inside the tool |
| Leaking internal URLs, SQL errors, or stack traces | Catch unexpected errors, log details server-side, and return a short generic message |
| Oversized payloads blowing up context or memory | Return only the fields the assistant needs, and cap result counts |

Let's add a small validator helper and update `InventoryTools.cs` to validate strictly, check scopes, and log a structured audit event for every call.

Create `InventoryMcpServer/InventoryTools.cs`:

```csharp
using System.ComponentModel;
using System.Diagnostics;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using ModelContextProtocol.Server;

namespace InventoryMcpServer;

[McpServerToolType]
public sealed partial class InventoryTools(
    IHttpClientFactory httpClientFactory,
    IHttpContextAccessor httpContextAccessor,
    ILogger<InventoryTools> logger)
{
    private const int MinSkuLength = 3;
    private const int MaxSkuLength = 50;
    private const int MaxListLimit = 25;

    [GeneratedRegex("^[A-Z0-9-]+$", RegexOptions.CultureInvariant)]
    private static partial Regex SkuPattern();

    [McpServerTool]
    [Description("Gets inventory details for a single product by its SKU (letters, digits, and hyphens only).")]
    public async Task<string> GetProduct(
        [Description("The exact SKU, for example SKU-100.")]
        string sku,
        CancellationToken cancellationToken)
    {
        var stopwatch = Stopwatch.StartNew();
        var clientName = GetClientName();

        if (!HasScope("inventory:read"))
        {
            LogToolCall("GetProduct", clientName, "forbidden", stopwatch.ElapsedMilliseconds, null);
            return ErrorResult("This client is not permitted to read inventory.");
        }

        if (!TryNormalizeSku(sku, out var normalizedSku, out var validationError))
        {
            LogToolCall("GetProduct", clientName, "invalid_input", stopwatch.ElapsedMilliseconds, null);
            return ErrorResult(validationError);
        }

        try
        {
            var client = httpClientFactory.CreateClient("InventoryApi");
            using var response = await client.GetAsync(
                "/api/products/" + Uri.EscapeDataString(normalizedSku),
                cancellationToken);

            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                LogToolCall("GetProduct", clientName, "not_found", stopwatch.ElapsedMilliseconds, normalizedSku);
                return ErrorResult($"No product was found for SKU '{normalizedSku}'.");
            }

            if (!response.IsSuccessStatusCode)
            {
                LogToolCall("GetProduct", clientName, $"upstream_{(int)response.StatusCode}", stopwatch.ElapsedMilliseconds, normalizedSku);
                return ErrorResult("The Inventory API is temporarily unavailable.");
            }

            var product = await response.Content
                .ReadFromJsonAsync<ProductResponse>(cancellationToken: cancellationToken);

            if (product is null)
            {
                LogToolCall("GetProduct", clientName, "empty_response", stopwatch.ElapsedMilliseconds, normalizedSku);
                return ErrorResult("The Inventory API returned an unexpected response.");
            }

            LogToolCall("GetProduct", clientName, "ok", stopwatch.ElapsedMilliseconds, normalizedSku);

            return JsonSerializer.Serialize(new
            {
                success = true,
                product = new { product.Sku, product.Name, product.Stock }
            });
        }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            LogToolCall("GetProduct", clientName, "timeout", stopwatch.ElapsedMilliseconds, normalizedSku);
            return ErrorResult("The Inventory API timed out. Please try again.");
        }
        catch (HttpRequestException ex)
        {
            logger.LogError(ex, "Inventory API request failed for tool {Tool} and client {Client}", "GetProduct", clientName);
            LogToolCall("GetProduct", clientName, "upstream_error", stopwatch.ElapsedMilliseconds, normalizedSku);
            return ErrorResult("The Inventory API is temporarily unavailable.");
        }
    }

    [McpServerTool]
    [Description("Lists low-stock products up to a maximum of 25 items.")]
    public async Task<string> ListLowStock(
        [Description("Stock threshold between 0 and 10000.")]
        int threshold = 10,
        [Description("Maximum number of products to return (1 to 25).")]
        int limit = 10,
        CancellationToken cancellationToken = default)
    {
        var stopwatch = Stopwatch.StartNew();
        var clientName = GetClientName();

        if (!HasScope("inventory:read"))
        {
            LogToolCall("ListLowStock", clientName, "forbidden", stopwatch.ElapsedMilliseconds, null);
            return ErrorResult("This client is not permitted to read inventory.");
        }

        if (threshold is < 0 or > 10_000)
        {
            LogToolCall("ListLowStock", clientName, "invalid_input", stopwatch.ElapsedMilliseconds, null);
            return ErrorResult("Threshold must be between 0 and 10000.");
        }

        if (limit is < 1 or > MaxListLimit)
        {
            LogToolCall("ListLowStock", clientName, "invalid_input", stopwatch.ElapsedMilliseconds, null);
            return ErrorResult($"Limit must be between 1 and {MaxListLimit}.");
        }

        try
        {
            var client = httpClientFactory.CreateClient("InventoryApi");
            using var response = await client.GetAsync(
                $"/api/products/low-stock?threshold={threshold}&limit={limit}",
                cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                LogToolCall("ListLowStock", clientName, $"upstream_{(int)response.StatusCode}", stopwatch.ElapsedMilliseconds, null);
                return ErrorResult("The Inventory API is temporarily unavailable.");
            }

            var items = await response.Content
                .ReadFromJsonAsync<List<ProductResponse>>(cancellationToken: cancellationToken) ?? [];

            // Enforce the cap on the output side too in case the upstream API ignores `limit`.
            var bounded = items.Take(MaxListLimit).Select(p => new { p.Sku, p.Name, p.Stock }).ToList();
            LogToolCall("ListLowStock", clientName, "ok", stopwatch.ElapsedMilliseconds, null);

            return JsonSerializer.Serialize(new
            {
                success = true,
                count = bounded.Count,
                products = bounded
            });
        }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            LogToolCall("ListLowStock", clientName, "timeout", stopwatch.ElapsedMilliseconds, null);
            return ErrorResult("The Inventory API timed out. Please try again.");
        }
        catch (HttpRequestException ex)
        {
            logger.LogError(ex, "Inventory API request failed for tool {Tool} and client {Client}", "ListLowStock", clientName);
            LogToolCall("ListLowStock", clientName, "upstream_error", stopwatch.ElapsedMilliseconds, null);
            return ErrorResult("The Inventory API is temporarily unavailable.");
        }
    }

    private static bool TryNormalizeSku(string? raw, out string normalized, out string error)
    {
        normalized = (raw ?? "").Trim().ToUpperInvariant();

        if (normalized.Length is < MinSkuLength or > MaxSkuLength)
        {
            error = $"The SKU must contain between {MinSkuLength} and {MaxSkuLength} characters.";
            return false;
        }

        if (!SkuPattern().IsMatch(normalized))
        {
            error = "The SKU may only contain letters, digits, and hyphens.";
            return false;
        }

        error = "";
        return true;
    }

    private string GetClientName() =>
        httpContextAccessor.HttpContext?.User.Identity?.Name ?? "unknown";

    private bool HasScope(string requiredScope) =>
        httpContextAccessor.HttpContext?.User.HasClaim("scope", requiredScope) == true;

    private void LogToolCall(string tool, string client, string outcome, long elapsedMs, string? sku)
    {
        logger.LogInformation(
            "MCP tool call completed: tool={Tool} client={Client} outcome={Outcome} elapsedMs={ElapsedMs} sku={Sku}",
            tool, client, outcome, elapsedMs, sku ?? "-");
    }

    private static string ErrorResult(string message) =>
        JsonSerializer.Serialize(new { success = false, error = message });
}

public sealed record ProductResponse(string Sku, string Name, int Stock);
```

`builder.Services.AddHttpContextAccessor();` in `Program.cs` makes the authenticated `HttpContext.User` claims available inside `InventoryTools`.

Note the **defense in depth** on `ListLowStock`: even though we validate `limit` before calling the API, we still apply `.Take(MaxListLimit)` to the response before serializing it back to the model. And `InventoryApi` itself should still validate `sku`, `threshold`, and `limit` independently—see [ASP.NET Core 10 Minimal APIs](/posts/minimal-api-aspnet-core-9/) for keeping validation close to your endpoints.

## Layer 4: Audit Logging Without Leaking Secrets

Structured logs answer the questions you actually ask during an incident:

- Which client called which tool?
- How often are `invalid_input`, `forbidden`, or `upstream_5xx` outcomes happening?
- Did latency spike right before callers started hitting `429`?

Just as important is what **not** to log:

- Never log the `X-Api-Key` header value (not even the first few characters).
- Never log raw request bodies from prompts or untrusted tool parameters if they might carry PII or secrets.
- Never forward raw upstream exception messages back to the AI host.

## Quick Verification Checklist

Before deploying, test each layer explicitly with `curl`:

```bash
# 1. Missing API key -> expect 401 Unauthorized
curl -i -X POST https://localhost:5201/ \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 2. Invalid API key -> expect 401 Unauthorized (and 429 after 10 attempts/min)
curl -i -X POST https://localhost:5201/ \
  -H "X-Api-Key: wrong-key" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 3. Valid API key -> expect 200 OK
curl -i -X POST https://localhost:5201/ \
  -H "X-Api-Key: $MCP_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 4. Burst 35 calls with the same key -> expect 429 Too Many Requests + Retry-After
```

Also double-check these before shipping:

- [ ] `Authentication:ApiKey:Clients` is loaded from a secret store, never committed to source control.
- [ ] `InventoryApi:ApiKey` stays exclusively inside `InventoryMcpServer`—never exposed in tool descriptions or responses.
- [ ] Every state-changing tool checks a separate write scope (e.g. `inventory:write`) and ideally requires human confirmation in the AI host.
- [ ] `ForwardedHeaders` is configured if running behind a reverse proxy or load balancer.
- [ ] `InventoryApi` still validates authorization, inputs, and tenant boundaries on its own.

## Summary

Securing an MCP server is not a new kind of security—it is the same ASP.NET Core fundamentals applied to a caller that moves faster and fails differently than a browser. Combine hashed, rotatable API keys, per-client rate limiting in the right middleware order, strict allow-list validation with bounded outputs, and secret-free audit logs, and your MCP gateway stays predictable even when an AI assistant does not.
