---
layout: post
category: ASP.NET
title: "Building an MCP Server in .NET for Your Existing API"
seoTitle: "Build an MCP Server in .NET for an Existing API"
author: Saheb Ansari
authorRole: Technical Architect
date: 2026-12-19
series: "MCP in .NET"
seriesOrder: 1
excerpt: "Learn how to wrap an existing ASP.NET Core API as an MCP server, expose safe tools to AI assistants, and keep credentials and business rules under server control."
mermaid: true
---

Your API may already contain the useful operations an AI assistant needs. It knows how to look up customers, create orders, read inventory, or inspect a support ticket. The problem is that the assistant does not naturally know about those operations, their inputs, or their authentication rules.

The Model Context Protocol, or MCP, gives applications a standard way to describe tools and data to AI hosts. Instead of asking an assistant to call your API directly, you can add an MCP server that exposes a small, intentional tool list.

## Architecture at a Glance

```mermaid
flowchart LR
    Host["AI Host<br/>VS Code, Copilot, or MCP client"]

    subgraph MCP["ASP.NET Core MCP Server"]
        Auth["Authentication"]
        Tools["MCP Tool Surface"]
        Validation["Input validation"]
        Audit["Audit logging"]
        Secrets["Server-side API credentials"]
    end

    subgraph API["Existing Inventory API"]
        REST["REST endpoints"]
        Rules["Domain and tenant rules"]
        Monitor["Existing monitoring"]
    end

    DB[(Database)]

    Host -->|"1. Discover tools"| Tools
    Host -->|"2. Call a tool over Streamable HTTP"| Tools
    Tools --> Auth
    Tools --> Validation
    Tools -->|"Allowed operation"| REST
    Secrets -.-> REST
    Audit -.-> Tools
    REST --> Rules
    Rules --> DB
    DB --> Rules
    Rules --> REST
    REST -->|"3. Structured API response"| Tools
    Tools -->|"4. MCP result"| Host

    style Host fill:#eef2ff,stroke:#4f46e5,color:#312e81
    style Auth fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style Tools fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style Validation fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style Audit fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style Secrets fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style REST fill:#ecfeff,stroke:#0891b2,color:#164e63
    style Rules fill:#ecfeff,stroke:#0891b2,color:#164e63
    style Monitor fill:#ecfeff,stroke:#0891b2,color:#164e63
    style DB fill:#ecfdf5,stroke:#059669,color:#064e3b
```

In this tutorial, we will connect an MCP server to an existing ASP.NET Core API. The MCP server will act as a controlled gateway:

- The AI host discovers MCP tools.
- The MCP server validates the request.
- Your existing API continues to own authentication and business logic.
- API credentials stay on the server.

We will use an inventory API as the example, but the same pattern works for CRM systems, ticketing APIs, document services, and internal company platforms.

## What We Are Building

We need two applications:

1. **Inventory API** - an existing ASP.NET Core API that exposes inventory endpoints.
2. **Inventory MCP server** - a small ASP.NET Core application that exposes MCP tools and calls the Inventory API.

The flow looks like this:

```text
AI host -> MCP server -> existing Inventory API -> database
```

The AI host should never receive or need your internal API key. The MCP server holds that secret and forwards only permitted operations.

## Why Not Call the REST API Directly?

An AI model can be given an OpenAPI document or a REST endpoint, but that does not automatically turn the endpoint into a safe, well-described operation. MCP is useful because it gives the host:

- A typed list of tools
- Human-readable descriptions
- Structured input and output
- A standard transport
- A consistent way to invoke tools

MCP does not replace your API. It provides a secure and discoverable adapter around it.

## Prerequisites

You need:

- .NET 9 or .NET 10 SDK
- A code editor such as Visual Studio or Visual Studio Code
- An MCP-compatible AI host
- Basic familiarity with ASP.NET Core and dependency injection

Check your SDK version:

```bash
dotnet --version
```

## Step 1: Create the Solution

Start with two web projects:

```bash
dotnet new sln -n InventoryMcpDemo
dotnet new webapi -n InventoryApi
dotnet new web -n InventoryMcpServer

dotnet sln InventoryMcpDemo.sln add InventoryApi/InventoryApi.csproj
dotnet sln InventoryMcpDemo.sln add InventoryMcpServer/InventoryMcpServer.csproj
```

The first project represents the API you already have. The second project is the MCP adapter.

## Step 2: Add the MCP NuGet Package

Run this command inside the MCP server project:

```bash
cd InventoryMcpServer
dotnet add package ModelContextProtocol.AspNetCore
```

The `ModelContextProtocol.AspNetCore` package provides HTTP transport support, dependency injection extensions, and attribute-based tool discovery.

## Step 3: Add an Inventory Endpoint to the Existing API

Suppose the existing API already returns a product by SKU. For a complete runnable example, add this minimal endpoint to `InventoryApi/Program.cs`:

```csharp
using System.Collections.Concurrent;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi();

var app = builder.Build();

app.MapOpenApi();

var products = new ConcurrentDictionary<string, Product>(StringComparer.OrdinalIgnoreCase)
{
    ["SKU-100"] = new Product("SKU-100", "Developer Notebook", 42),
    ["SKU-200"] = new Product("SKU-200", "Mechanical Keyboard", 18)
};

app.MapGet("/api/products/{sku}", (string sku) =>
{
    return products.TryGetValue(sku, out var product)
        ? Results.Ok(product)
        : Results.NotFound();
})
.WithName("GetProduct")
.WithSummary("Returns a product by SKU.");

app.Run();

public sealed record Product(string Sku, string Name, int Stock);
```

Run this API in a separate terminal:

```bash
cd InventoryApi
dotnet run --urls http://localhost:5100
```

This endpoint is deliberately small. In a real application, it will usually contain authorization, database access, caching, and domain validation.

Test it:

```bash
curl http://localhost:5100/api/products/SKU-100
```

You should receive product JSON.

## Step 4: Configure the MCP Server

Open `InventoryMcpServer/Program.cs` and replace it with the following:

```csharp
using InventoryMcpServer;
using ModelContextProtocol.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services
    .AddMcpServer()
    .WithHttpTransport(options =>
    {
        // Stateless mode is a good default for a tool adapter.
        // It does not keep per-session state between MCP requests.
        options.SessionMode = HttpServerSessionMode.Stateless;
    })
    .WithToolsFromAssembly();

builder.Services.AddHttpClient("InventoryApi", client =>
{
    var baseUrl = builder.Configuration["InventoryApi:BaseUrl"]
        ?? "http://localhost:5100";

    client.BaseAddress = new Uri(baseUrl);
    client.Timeout = TimeSpan.FromSeconds(10);
});

var app = builder.Build();

app.MapMcp();

app.Run();
```

The `WithToolsFromAssembly()` call searches the project for classes marked as MCP tool types.

## Step 5: Create a Tool for the Existing Endpoint

Create `InventoryMcpServer/InventoryTools.cs`:

```csharp
using System.ComponentModel;
using System.Text.Json;
using ModelContextProtocol.Server;

namespace InventoryMcpServer;

[McpServerToolType]
public sealed class InventoryTools
{
    private readonly IHttpClientFactory _httpClientFactory;

    public InventoryTools(IHttpClientFactory httpClientFactory)
    {
        _httpClientFactory = httpClientFactory;
    }

    [McpServerTool]
    [Description("Gets inventory details for a product by its SKU.")]
    public async Task<string> GetProduct(
        [Description("The exact SKU, for example SKU-100.")]
        string sku,
        CancellationToken cancellationToken)
    {
        var normalizedSku = sku.Trim();

        if (normalizedSku.Length is < 3 or > 50)
        {
            return JsonSerializer.Serialize(new
            {
                success = false,
                error = "The SKU must contain between 3 and 50 characters."
            });
        }

        var client = _httpClientFactory.CreateClient("InventoryApi");
        using var response = await client.GetAsync(
            "/api/products/" + Uri.EscapeDataString(normalizedSku),
            cancellationToken);

        if (response.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return JsonSerializer.Serialize(new
            {
                success = false,
                error = $"No product was found for SKU '{normalizedSku}'."
            });
        }

        if (!response.IsSuccessStatusCode)
        {
            return JsonSerializer.Serialize(new
            {
                success = false,
                error = "The Inventory API is temporarily unavailable."
            });
        }

        var product = await response.Content
            .ReadFromJsonAsync<ProductResponse>(cancellationToken: cancellationToken);

        return JsonSerializer.Serialize(new
        {
            success = true,
            product
        });
    }
}

public sealed record ProductResponse(
    string Sku,
    string Name,
    int Stock);
```

This is the key part of the integration:

- The MCP tool has a clear name and description.
- The SKU parameter has its own description.
- The tool validates input before calling the API.
- HTTP status codes are converted into useful results.
- The MCP client receives structured JSON text.

## Step 6: Run the MCP Server

Configure the Inventory API URL in `launchSettings.json` or `appsettings.Development.json`:

```json
{
  "InventoryApi": {
    "BaseUrl": "http://localhost:5100"
  }
}
```

Start the MCP server:

```bash
cd InventoryMcpServer
dotnet run --urls http://localhost:5200
```

By default, `app.MapMcp()` adds an MCP endpoint to the ASP.NET Core app. The MCP host will normally connect to the base server URL or the MCP endpoint shown by the SDK and its host configuration.

When a host asks for available tools, it should discover `GetProduct`. Its model-facing description is built from the method name and `[Description]` attributes.

## Step 7: Test the Tool Flow

You can test the Inventory API directly:

```bash
curl http://localhost:5100/api/products/SKU-100
```

Then ask an MCP-enabled assistant a question such as:

```text
Can you check the inventory for SKU-100?
```

The expected flow is:

1. The host sees that `GetProduct` is available.
2. The model supplies `sku = "SKU-100"`.
3. The MCP server validates the input.
4. The MCP server calls `/api/products/SKU-100`.
5. The existing API returns the product.
6. The MCP server sends a structured result back to the host.
7. The assistant summarizes the result.

If the host does not automatically use the tool, ask it explicitly to use the `GetProduct` MCP tool.

## Protecting a Real API

A tutorial endpoint is fine for local development, but a real MCP server needs stronger controls.

### Keep Secrets Server-Side

Never put an API key, database connection string, or management token in the MCP tool description or in an AI prompt.

Configure the secret in the MCP server's environment:

```bash
export InventoryApi__ApiKey="your-server-secret"
```

On Windows PowerShell:

```powershell
$env:InventoryApi__ApiKey = "your-server-secret"
```

Then add the header inside the named HTTP client:

```csharp
var apiKey = builder.Configuration["InventoryApi:ApiKey"];

builder.Services.AddHttpClient("InventoryApi", client =>
{
    client.BaseAddress = new Uri(
        builder.Configuration["InventoryApi:BaseUrl"] ??
        "https://inventory.internal");

    if (!string.IsNullOrWhiteSpace(apiKey))
    {
        client.DefaultRequestHeaders.Add("X-API-Key", apiKey);
    }
});
```

In production, use Azure Key Vault, AWS Secrets Manager, environment secrets, or your platform's secret manager. Avoid storing secrets in source control.

### Expose Only the Operations You Intentionally Support

Do not automatically expose administrative operations just because they exist in a controller. Ask:

- Is this tool safe for an AI to invoke?
- Does it require confirmation for a state-changing action?
- Could the model supply an unexpectedly large value?
- Should the result be filtered by tenant or user?

A good MCP surface is usually smaller than the full REST API surface.

### Add Authorization to the MCP Endpoint

HTTP MCP servers can use ASP.NET Core authentication and authorization. The exact identity provider depends on your host, but the MCP endpoint should not rely only on network boundaries.

A typical configuration is:

```csharp
builder.Services.AddAuthentication();
builder.Services.AddAuthorization();

var app = builder.Build();

app.UseAuthentication();
app.UseAuthorization();

app.MapMcp().RequireAuthorization();
```

For a public or enterprise deployment, replace this skeleton with a real OpenID Connect or OAuth provider and validate issuer, audience, and required scopes.

### Validate and Bound Every Input

Tool descriptions guide a model, but they are not validation. Always enforce:

- Required values
- Maximum lengths
- Allowed enums
- Numeric ranges
- Date formats
- Pagination limits
- Tenant ownership

Your existing API should validate again. Never rely on MCP validation as the only protection.

### Do Not Return Sensitive Data

An API response may contain fields that should not reach an AI host:

- Password hashes
- Internal IDs
- Cost or margin details
- Personal information
- Internal notes
- Security metadata

Map API responses into a purpose-built MCP DTO before returning JSON.

### Decide Whether Writes Need Confirmation

Read-only tools are easy to add. Tools that create, update, or delete resources deserve more care.

For a write operation:

- Require explicit confirmation in the assistant workflow.
- Perform authorization on the MCP server.
- Re-check authorization in the existing API.
- Use idempotency keys for operations that create resources.
- Return an operation ID that can be reviewed.

The MCP server is an orchestration boundary, but it is not a replacement for domain safeguards.

## Adding More Tools

Once `GetProduct` works, add tools one at a time. Common inventory operations might include:

```text
ListLowStockProducts
SearchProducts
GetProduct
UpdateStock
CreatePurchaseOrder
```

For `UpdateStock`, use a separate tool that:

1. Checks the user's permission.
2. Resolves the tenant.
3. Calls the existing API.
4. Returns a concise success or failure response.

Avoid broad tools like `CallAnyEndpoint`. Such tools expose too much of the API and make permission, validation, and auditing much harder.

## MCP vs. Direct REST Integration

| Concern | Direct REST call | MCP adapter |
|---|---|---|
| Tool discovery | Custom or OpenAPI-based | Standard MCP capability |
| Input descriptions | API schema | MCP tool schema and descriptions |
| Secret handling | Depends on client | Keep secrets in MCP server |
| API changes | Caller may depend on internals | Adapter can stabilize the tool contract |
| Permission model | Your API's responsibility | MCP and API both enforce authorization |
| Suitable for | Explicit application code | AI hosts and agent workflows |

MCP should not add a second copy of your entire domain. It should expose the smallest useful set of operations to AI hosts.

## Local HTTP Security

When running locally, remember that MCP HTTP endpoints can be reached by applications on the network. Follow these practices:

- Bind to loopback for local-only development.
- Configure ASP.NET Core host filtering.
- Keep API credentials in environment variables or user secrets.
- Do not enable CORS unless a browser-based host genuinely needs it.
- Use HTTPS and authentication in production.

For development, you can keep the server on `localhost`, while production should use a real hostname and TLS certificate.

## Testing the MCP Adapter

Useful tests include:

### Unit Tests

Test the tool class with a fake `IHttpClientFactory` or mock HTTP message handler:

- Valid SKU
- Too-short SKU
- Too-long SKU
- Successful API response
- 404 response
- API timeout
- Unexpected API status
- Malformed API JSON

### Integration Tests

Start the MCP server and existing API together in a test host. Call the MCP endpoint, discover tools, invoke `GetProduct`, and verify the response.

### End-to-End Tests

Test through a real MCP host with a fixed set of prompts:

- "Get SKU-100"
- "Find the product named keyboard"
- "Update 100 units" if it is a write tool

Record the tool calls and returned values. Model language can change, but the MCP request and application behavior should remain predictable.

## Common Problems

### The tool is not discovered

Check the following:

- The class has `[McpServerToolType]`.
- The method has `[McpServerTool]`.
- The server calls `WithToolsFromAssembly()` or `WithTools<T>()`.
- The project is rebuilt.
- The MCP host is connecting to the correct endpoint.

### The API call fails from the MCP server

Confirm:

- The API URL is reachable from the server process.
- The base address has the correct scheme and port.
- DNS works in containers or remote environments.
- The API key or bearer token is configured.
- CORS is unrelated to server-to-server HTTP calls.

### The model passes an invalid SKU

Descriptions help, but server-side validation is mandatory. Normalize input and reject values that do not meet your contract.

### Everything is exposed

Reduce the tool surface. Most MCP servers should expose fewer operations with more explicit descriptions than a complete REST API.

## Final Architecture

A practical production setup separates the AI-facing integration surface from your existing application. The diagram at the beginning shows the complete request path and the responsibilities of each component.

This is an adapter, not a second copy of your business logic. The MCP server translates AI operations into your existing application; the REST API and domain services remain responsible for correctness.

## Conclusion

You do not need to rewrite an existing API to make it available in an MCP workflow. Add a focused ASP.NET Core MCP server, register small tool classes, and have those tools call your existing service.

Start with one read-only operation. Give it a clear name and description, validate every input, keep secrets server-side, and test the complete tool flow. Once that foundation is working, add more tools incrementally.

The real advantage is not just that an AI can call an endpoint. It is that your team gets a consistent, auditable, and controlled integration surface while the existing API continues to own the application rules.

If the API itself still needs protecting, start with [API key and Basic authentication in ASP.NET Core 10](/posts/key-based-basic-authentication-aspnet-core-9/).
