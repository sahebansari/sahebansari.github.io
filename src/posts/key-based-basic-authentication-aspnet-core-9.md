---
layout: post
category: ASP.NET
title: "Implementing Key-Based and Basic Authentication in the same ASP.NET Core 10 Project"
seoTitle: "API Key and Basic Auth in ASP.NET Core 10"
author: Saheb Ansari
authorRole: Software Engineer
date: 2024-12-07
updated: 2026-12-29
series: "ASP.NET Core 10"
seriesOrder: 4
excerpt: "Implement API key and Basic authentication in one ASP.NET Core 10 app, with separate endpoint policies, safe secrets and sample code."
---

> **Updated December 2026.** I first wrote this post for ASP.NET Core 9. It now targets ASP.NET Core 10, the current long-term support release, and I ran every C# example here on .NET 10. The address of the page still says 9 so that old links keep working.

## Introduction

Sometimes one application has two kinds of callers: other systems, and people. ASP.NET Core lets you register more than one authentication scheme and choose which one protects each endpoint. In this post we build both an API key scheme and a Basic scheme in a single ASP.NET Core 10 project.

## Understanding Authentication Mechanisms

**Key-based authentication:** the client sends a secret key with each request, here in an `X-Api-Key` header. It identifies an application rather than a person.

**Basic authentication:** the client sends a username and password in the `Authorization` header. They are only Base64 encoded, not encrypted, so anyone who can read the traffic can read the password.

Both send a reusable secret with every request, so **use them only over HTTPS**. They suit internal tools and server-to-server calls. For public user logins, use ASP.NET Core Identity or OpenID Connect instead.

## Why Use Two Authentication Methods?

Imagine you have:

- An API that external systems access using an API key.
- Endpoints that people or older tools open with a username and password.

Each scheme gets its own name and policy, and each endpoint picks the policy it needs.

## Getting Started

Create a controller-based web API project:

```bash
dotnet new webapi --use-controllers -n MultiAuthDemo -f net10.0
cd MultiAuthDemo
```

The `--use-controllers` option matters, because the template creates Minimal APIs by default.

## Step 1: Configure Authentication in Program.cs

```csharp
using Microsoft.AspNetCore.Identity;

// dotnet run -- hash-password "<password>"
if (args is ["hash-password", var password])
{
    Console.WriteLine(new PasswordHasher<string>().HashPassword("", password));
    return;
}

var builder = WebApplication.CreateBuilder(args);

// Register both schemes and bind their settings from configuration
builder.Services.AddAuthentication()
    .AddScheme<KeyAuthenticationOptions, KeyAuthenticationHandler>(
        "KeyAuthentication",
        options => builder.Configuration.GetSection("Authentication:Key").Bind(options))
    .AddScheme<BasicAuthenticationOptions, BasicAuthenticationHandler>(
        "BasicAuthentication",
        options => builder.Configuration.GetSection("Authentication:Basic").Bind(options));

// One policy per scheme
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("KeyPolicy", policy => policy
        .AddAuthenticationSchemes("KeyAuthentication")
        .RequireAuthenticatedUser())
    .AddPolicy("BasicPolicy", policy => policy
        .AddAuthenticationSchemes("BasicAuthentication")
        .RequireAuthenticatedUser());

builder.Services.AddControllers();

var app = builder.Build();

app.UseHttpsRedirection();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
```

The first few lines are a small helper that prints a password hash. We use it in step 4, so that the real password is never stored.

## Step 2: Key-Based Authentication

### Create Options for the API Key

```csharp
using Microsoft.AspNetCore.Authentication;

public class KeyAuthenticationOptions : AuthenticationSchemeOptions
{
    public string ApiKey { get; set; } = "";

    // Fail loudly instead of running with an empty key
    public override void Validate()
    {
        if (string.IsNullOrWhiteSpace(ApiKey))
            throw new InvalidOperationException("Authentication:Key:ApiKey is not configured.");
    }
}
```

There is no default key in the code. If you forget to configure one, requests to the scheme fail with a clear error in the log, instead of the API quietly accepting a well-known key.

### Create the Authentication Handler

```csharp
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

public class KeyAuthenticationHandler(
    IOptionsMonitor<KeyAuthenticationOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder)
    : AuthenticationHandler<KeyAuthenticationOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        // No key sent: this scheme has nothing to say about the request
        if (!Request.Headers.TryGetValue("X-Api-Key", out var apiKey))
            return Task.FromResult(AuthenticateResult.NoResult());

        if (!KeysMatch(apiKey.ToString(), Options.ApiKey))
            return Task.FromResult(AuthenticateResult.Fail("Invalid API key."));

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, "ApiClient")], Scheme.Name);
        var ticket = new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name);

        return Task.FromResult(AuthenticateResult.Success(ticket));
    }

    // Hashing gives both values the same length; FixedTimeEquals does not
    // stop at the first difference, so timing reveals nothing about the key.
    private static bool KeysMatch(string provided, string expected) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(provided)),
            SHA256.HashData(Encoding.UTF8.GetBytes(expected)));
}
```

If you have an older handler, note two things:

1. The constructor no longer takes `ISystemClock`. That version is obsolete.
2. A missing header returns `NoResult()`, not `Fail()`. Nothing went wrong; the caller just didn't use this scheme. The endpoint still answers `401`.

## Step 3: Basic Authentication

### Create Basic Options

```csharp
using Microsoft.AspNetCore.Authentication;

public class BasicAuthenticationOptions : AuthenticationSchemeOptions
{
    public string Username { get; set; } = "";
    public string PasswordHash { get; set; } = "";

    public override void Validate()
    {
        if (string.IsNullOrWhiteSpace(Username) || string.IsNullOrWhiteSpace(PasswordHash))
            throw new InvalidOperationException("Authentication:Basic is not configured.");
    }
}
```

### Create the Authentication Handler

```csharp
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

public class BasicAuthenticationHandler(
    IOptionsMonitor<BasicAuthenticationOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder)
    : AuthenticationHandler<BasicAuthenticationOptions>(options, logger, encoder)
{
    private static readonly PasswordHasher<string> Hasher = new();

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!AuthenticationHeaderValue.TryParse(Request.Headers.Authorization, out var header)
            || !"Basic".Equals(header.Scheme, StringComparison.OrdinalIgnoreCase))
            return Task.FromResult(AuthenticateResult.NoResult());

        if (!TryReadCredentials(header.Parameter, out var username, out var password))
            return Task.FromResult(AuthenticateResult.Fail("Malformed Basic credentials."));

        // Always verify the password, so a wrong username takes as long as a wrong password
        var passwordOk = Hasher.VerifyHashedPassword("", Options.PasswordHash, password)
            != PasswordVerificationResult.Failed;

        if (!passwordOk || username != Options.Username)
            return Task.FromResult(AuthenticateResult.Fail("Invalid username or password."));

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, username)], Scheme.Name);
        var ticket = new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name);

        return Task.FromResult(AuthenticateResult.Success(ticket));
    }

    // Tells the client which scheme to use when credentials are missing or wrong
    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        Response.Headers.WWWAuthenticate = "Basic realm=\"MultiAuthDemo\", charset=\"UTF-8\"";
        return Task.CompletedTask;
    }

    private static bool TryReadCredentials(string? encoded, out string username, out string password)
    {
        username = password = "";

        // TryFromBase64String returns false on bad input instead of throwing
        var buffer = new byte[encoded?.Length ?? 0];
        if (!Convert.TryFromBase64String(encoded ?? "", buffer, out var length))
            return false;

        // Only the first colon separates; a password may contain more
        var parts = Encoding.UTF8.GetString(buffer, 0, length).Split(':', 2);
        if (parts.Length != 2) return false;

        (username, password) = (parts[0], parts[1]);
        return true;
    }
}
```

The `WWW-Authenticate` header in `HandleChallengeAsync` is part of the HTTP standard. It is also what makes a browser show its login box.

`PasswordHasher` comes with ASP.NET Core, so there is no package to add. It is slow on purpose, and Basic authentication runs it on every request, which is another reason to keep this scheme for low-traffic endpoints. To support many users, replace the single configured user with a lookup in your database.

## Step 4: Store the Secrets

Keep secrets out of the code and out of `appsettings.json`. During development, use the Secret Manager. First, create the password hash:

```bash
dotnet run -- hash-password "choose-a-long-password"
```

Then save the values, pasting the hash in single quotes:

```bash
dotnet user-secrets init
dotnet user-secrets set "Authentication:Key:ApiKey" "choose-a-long-random-key"
dotnet user-secrets set "Authentication:Basic:Username" "testuser"
dotnet user-secrets set "Authentication:Basic:PasswordHash" 'paste-the-hash-here'
```

In production, supply the same settings through environment variables, such as `Authentication__Key__ApiKey`, or a secret store such as Azure Key Vault.

## Step 5: Create Secured Endpoints

```csharp
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

[ApiController]
[Route("api")]
public class ApiController : ControllerBase
{
    [HttpGet("key-secure")]
    [Authorize(Policy = "KeyPolicy")]
    public IActionResult SecureWithKey() =>
        Ok(new { Message = "You accessed this using an API Key!" });

    [HttpGet("basic-secure")]
    [Authorize(Policy = "BasicPolicy")]
    public IActionResult SecureWithBasic() =>
        Ok(new { Message = "You accessed this using Basic Authentication!" });
}
```

## Step 6: Test Both Schemes

You can use Postman, or `curl` as below. Replace the port with the one shown when the app starts.

### API Key

```bash
curl https://localhost:5001/api/key-secure -H "X-Api-Key: choose-a-long-random-key"
```

Response: `{ "message": "You accessed this using an API Key!" }`

### Basic Authentication

```bash
curl https://localhost:5001/api/basic-secure -u "testuser:choose-a-long-password"
```

Response: `{ "message": "You accessed this using Basic Authentication!" }`

### Check the Failures Too

| Request | Result |
|---------|--------|
| No key, or a wrong key, to `key-secure` | `401` |
| No credentials to `basic-secure` | `401` with a `WWW-Authenticate` header |
| Wrong password, or a header that isn't valid Base64 | `401` |
| A valid API key sent to `basic-secure` | `401`, because that policy accepts only the Basic scheme |

## Before You Go to Production

1. Give each client its own API key, so you can revoke one without affecting the others.
2. Store a hash of each key rather than the key itself.
3. Add rate limiting to slow down guessing. ASP.NET Core has it built in, through `AddRateLimiter`.
4. Never write the `Authorization` or `X-Api-Key` header to your logs.
5. Accept only [TLS 1.2 or 1.3](/posts/tls-1-2-security-web-api/), because both schemes send the secret with every request.

## Wrapping Up

And that's it! You now have an ASP.NET Core 10 project with key-based and Basic authentication running side by side, and without a secret in the source code.

Keep coding and stay secure! 🚀
