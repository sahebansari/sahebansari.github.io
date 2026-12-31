---
layout: post
category: ASP.NET
title: "Exploring ASP.NET Core 10: Features and Examples"
seoTitle: "ASP.NET Core 10: Key Features"
author: Saheb Ansari
authorRole: Software Engineer
date: 2024-11-30
updated: 2026-12-29
series: "ASP.NET Core 10"
seriesOrder: 1
excerpt: "A tour of what is new in ASP.NET Core 10, with working examples: validation, server-sent events, OpenAPI 3.1, JSON Patch and more."
---

> **Updated December 2026.** I first wrote this post for ASP.NET Core 9. It now targets ASP.NET Core 10, the current long-term support release, and I ran every C# API example here on .NET 10. The address of the page still says 9 so that old links keep working.

ASP.NET Core 10 shipped with .NET 10 in November 2025. .NET 11 is out as well, but .NET 10 is the long-term support release, with support until November 2028, so it is the version I would pick for most production work today.

This post covers the features I find most useful for building APIs, each with a small example.

## Built-in Validation for Minimal APIs

Controllers have always validated their models. Minimal APIs did not, so you wrote the checks yourself or added a library. In ASP.NET Core 10 it takes one line:

```csharp
builder.Services.AddValidation();
```

After that, the usual data annotation attributes work on query, header and body parameters, including records:

```csharp
app.MapPost("/orders", (CreateOrder order) =>
    TypedResults.Ok($"Ordered {order.Quantity} x {order.Sku}"));

public record CreateOrder(
    [Required, StringLength(20)] string Sku,
    [Range(1, 100)] int Quantity);
```

Send an empty `sku` and a quantity of 500, and the endpoint never runs. The client gets a `400` response:

```json
{
  "title": "One or more validation errors occurred.",
  "errors": {
    "Sku": ["The Sku field is required."],
    "Quantity": ["The field Quantity must be between 1 and 100."]
  }
}
```

To switch validation off for one endpoint, call `.DisableValidation()` on it.

## Server-Sent Events

Server-sent events (SSE) let the server push a stream of messages to the client over a normal HTTP response. They suit one-way updates such as prices, progress or notifications, where SignalR would be more than you need.

Return an `IAsyncEnumerable<T>` through `TypedResults.ServerSentEvents`:

```csharp
app.MapGet("/prices", (CancellationToken cancellationToken) =>
    TypedResults.ServerSentEvents(ReadPrices(cancellationToken), eventType: "price"));

static async IAsyncEnumerable<PriceTick> ReadPrices(
    [EnumeratorCancellation] CancellationToken cancellationToken)
{
    while (!cancellationToken.IsCancellationRequested)
    {
        yield return new PriceTick("TERRA", Random.Shared.Next(100, 120));
        await Task.Delay(1000, cancellationToken);
    }
}

public record PriceTick(string Symbol, decimal Price);
```

`[EnumeratorCancellation]` needs `using System.Runtime.CompilerServices;`. In the browser, the built-in `EventSource` reads the stream:

```javascript
const prices = new EventSource('/prices');
prices.addEventListener('price', e => console.log(JSON.parse(e.data)));
```

## OpenAPI 3.1, YAML and XML Comments

The built-in OpenAPI support that arrived in ASP.NET Core 9 gets three useful upgrades:

- Documents use **OpenAPI 3.1** by default.
- They can be served as **YAML** as well as JSON.
- **XML doc comments** in your code flow into the document.

```csharp
builder.Services.AddOpenApi();

var app = builder.Build();

app.MapOpenApi();
app.MapOpenApi("/openapi/{documentName}.yaml");

app.MapGet("/hello/{name}", Greetings.Hello);

public static class Greetings
{
    /// <summary>Returns a greeting.</summary>
    /// <param name="name">The name of the person to greet.</param>
    /// <response code="200">The greeting text.</response>
    public static string Hello(string name) => $"Hello, {name}!";
}
```

For the comments to be picked up, turn on the XML file in your project:

```xml
<PropertyGroup>
  <GenerateDocumentationFile>true</GenerateDocumentationFile>
</PropertyGroup>
```

Comments on lambdas are not captured, which is why the handler above is a named method. I cover the whole setup, including Swagger UI, in [OpenAPI in ASP.NET Core 10](/posts/openapi-support-aspnet-core-9-swagger/).

## API Endpoints Return 401 Instead of a Login Page

With cookie authentication, an anonymous call to a protected API used to be answered with a redirect to the login page. The client then tried to parse HTML as JSON.

ASP.NET Core 10 recognises API endpoints and returns `401` or `403` instead:

```csharp
app.MapGet("/account", () => TypedResults.Ok(new { Plan = "Pro" }))
   .RequireAuthorization();
```

This applies to `[ApiController]` controllers, SignalR endpoints, and minimal APIs that read or write JSON or return `TypedResults`. A minimal API that returns a plain string is not in that list and still redirects.

This is a behaviour change, so check it when you upgrade. If an endpoint relies on the redirect, add `.AllowCookieRedirect()` to it.

## JSON Patch with System.Text.Json

JSON Patch lets a client send only the changes to a resource. Until now it needed Newtonsoft.Json. There is now a version built on System.Text.Json:

```bash
dotnet add package Microsoft.AspNetCore.JsonPatch.SystemTextJson
```

```csharp
var profile = new Profile { Name = "Asha", City = "Pune" };

app.MapPatch("/profile", Results<Ok<Profile>, ValidationProblem> (JsonPatchDocument<Profile> patch) =>
{
    var updated = new Profile { Name = profile.Name, City = profile.City };
    var errors = new Dictionary<string, string[]>();

    patch.ApplyTo(updated, error =>
        errors[error.Operation.path ?? ""] = [error.ErrorMessage]);

    if (errors.Count > 0) return TypedResults.ValidationProblem(errors);

    profile = updated;
    return TypedResults.Ok(profile);
});

public class Profile
{
    public string Name { get; set; } = "";
    public string City { get; set; } = "";
}
```

The patch changes the object in place, and an error can leave it half changed. That is why the example patches a copy and keeps it only if everything worked.

Two cautions:

1. It is not a drop-in replacement for the Newtonsoft version. For example, dynamic types such as `ExpandoObject` are not supported.
2. Patch a class that contains only the fields a client may change, not your database entity.

## Passkeys in ASP.NET Core Identity

ASP.NET Core Identity now supports passkeys, so users can sign in with a fingerprint, face or device PIN instead of a password. The Blazor Web App template includes the registration and login screens when you create it with individual accounts:

```bash
dotnet new blazor -au Individual -n PasskeyDemo
```

## Simpler State Persistence in Blazor

A prerendered Blazor component runs twice: once on the server, then again when it becomes interactive. To avoid loading its data twice, you had to save and restore the state by hand. Now an attribute does it:

```razor
@code {
    [PersistentState]
    public Forecast[]? Forecasts { get; set; }

    protected override async Task OnInitializedAsync() =>
        Forecasts ??= await LoadForecastsAsync();
}
```

## Smaller Changes Worth Knowing

**Safer redirects.** `RedirectHttpResult.IsLocalUrl` tells you whether a return URL stays on your site, which helps prevent open redirect attacks:

```csharp
app.MapGet("/continue", (string returnUrl) =>
    RedirectHttpResult.IsLocalUrl(returnUrl)
        ? Results.LocalRedirect(returnUrl)
        : Results.Redirect("/"));
```

**Memory given back when idle.** The memory pools used by Kestrel, IIS and HTTP.sys now release memory when the app is quiet. You don't need to change anything.

**Local domains per project.** `dotnet new web --localhost-tld` sets a project up with a `.dev.localhost` address, which makes several local apps easier to tell apart.

## Before You Upgrade from 9

1. Change the target framework to `net10.0` and update the `Microsoft.AspNetCore.*` packages to 10.
2. Remove `.WithOpenApi()`. It is deprecated and gives the warning `ASPDEPR002`; use `AddOpenApiOperationTransformer` if you need to change an operation.
3. If you wrote OpenAPI transformers, expect some edits, because the `Microsoft.OpenApi` library moved to a new major version.
4. Test the pages and endpoints that use cookie login, because APIs now return `401` instead of redirecting.

Microsoft keeps the full lists in [What's new in ASP.NET Core 10](https://learn.microsoft.com/en-us/aspnet/core/release-notes/aspnetcore-10.0) and [Breaking changes in ASP.NET Core 10](https://learn.microsoft.com/en-us/aspnet/core/breaking-changes/10/overview).

## Conclusion

ASP.NET Core 10 removes a lot of small jobs from API projects: validation, streaming, documentation and correct status codes now work with little or no extra code. If you are still on .NET 8 or 9, both went out of support in November 2026, so this is a good time to move.

To see these features in a small working service, read [ASP.NET Core 10 Minimal APIs](/posts/minimal-api-aspnet-core-9/).
