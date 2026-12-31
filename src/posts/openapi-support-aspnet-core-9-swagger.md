---
layout: post
category: ASP.NET
title: "OpenAPI in ASP.NET Core 10: Building API Documentation with Swagger"
seoTitle: "OpenAPI and Swagger in ASP.NET Core 10"
author: Saheb Ansari
authorRole: Software Engineer
date: 2024-12-21
updated: 2026-12-29
series: "ASP.NET Core 10"
seriesOrder: 3
excerpt: "Generate OpenAPI 3.1 documents in ASP.NET Core 10 and use Swagger UI to explore and test your web API endpoints."
---

> **Updated December 2026.** I first wrote this post for ASP.NET Core 9. It now targets ASP.NET Core 10, the current long-term support release, and I ran every C# example here on .NET 10. The address of the page still says 9 so that old links keep working.

## Introduction

Hey there, fellow developers! If you build web APIs, you know how important good documentation is. ASP.NET Core can generate an OpenAPI document for your API without any third-party generator. In this post, we set it up in ASP.NET Core 10 and add Swagger UI on top, so you can read and test the API in a browser.

## What is OpenAPI?

OpenAPI is a standard format for describing HTTP APIs: the endpoints, parameters, request and response formats, and authentication. It grew out of the Swagger specification, which is why the two names are often mixed up. Today **OpenAPI** is the format, and **Swagger UI** is one of the tools that displays it.

## What Changed in ASP.NET Core 10

- Documents use **OpenAPI 3.1** by default. ASP.NET Core 9 produced 3.0.
- Documents can be served as **YAML** as well as JSON.
- **XML doc comments** are included in the document.
- `WithOpenApi()` is **deprecated**. You no longer need it.

If one of your tools can't read version 3.1 yet, you can go back to 3.0:

```csharp
builder.Services.AddOpenApi(options =>
{
    options.OpenApiVersion = Microsoft.OpenApi.OpenApiSpecVersion.OpenApi3_0;
});
```

## Setting Up the Project

```bash
dotnet new webapi -n MyApiProject -f net10.0
cd MyApiProject
dotnet add package Swashbuckle.AspNetCore.SwaggerUI
```

The template already references `Microsoft.AspNetCore.OpenApi`, which generates the document. It doesn't include a user interface, so we add the Swagger UI package. You don't need the full `Swashbuckle.AspNetCore` package.

If you are adding this to an existing project, install the generator too:

```bash
dotnet add package Microsoft.AspNetCore.OpenApi --version "10.0.*"
```

## Adding OpenAPI and Swagger UI

Replace the contents of `Program.cs` with this:

```csharp
var builder = WebApplication.CreateBuilder(args);

// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi(); // serves /openapi/v1.json

    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "My API v1");
    });
}

app.UseHttpsRedirection();

var api = app.MapGroup("/api").WithTags("Greetings");

api.MapGet("/greet", () => "Hello, World!")
    .WithName("Greet")
    .WithSummary("Greets everyone")
    .WithDescription("Returns a greeting message.");

app.Run();
```

`AddOpenApi()` registers the generator, `MapOpenApi()` serves the document, and `UseSwaggerUI()` displays it. The address in `SwaggerEndpoint` must match the one that `MapOpenApi()` serves.

Run the app and open these addresses, using the port shown in the terminal:

| Address | What you see |
|---------|--------------|
| `/openapi/v1.json` | The OpenAPI document |
| `/swagger` | Swagger UI |

Both are mapped only in development, so you don't publish the details of your API by accident.

### Serving YAML

Map a second address that ends in `.yaml`:

```csharp
app.MapOpenApi("/openapi/{documentName}.yaml");
```

## Describing Your Endpoints

`WithSummary` and `WithDescription` are fine for short text. For more detail, use XML comments. Turn them on in the project file:

```xml
<PropertyGroup>
  <GenerateDocumentationFile>true</GenerateDocumentationFile>
</PropertyGroup>
```

Then write the comments on a named method. Comments on lambdas are not picked up.

```csharp
api.MapGet("/greet/{name}", GreetingEndpoints.GreetByName)
    .WithName("GreetByName");

public static class GreetingEndpoints
{
    /// <summary>Greets one person.</summary>
    /// <param name="name">The name of the person to greet.</param>
    /// <response code="200">The greeting text.</response>
    public static string GreetByName(string name) => $"Hello, {name}!";
}
```

The summary, the parameter description and the response text all appear in Swagger UI. The class goes at the end of `Program.cs` or in its own file.

## Setting the Title and Version

By default, the title is your project name. A document transformer changes it, and anything else in the document:

```csharp
builder.Services.AddOpenApi(options =>
{
    options.AddDocumentTransformer((document, context, cancellationToken) =>
    {
        document.Info.Title = "My API";
        document.Info.Version = "v1";
        document.Info.Description = "Greets people by name.";
        return Task.CompletedTask;
    });
});
```

## Customizing Swagger UI

You can change how the page looks and behaves through its options:

```csharp
app.UseSwaggerUI(options =>
{
    options.SwaggerEndpoint("/openapi/v1.json", "My API v1");
    options.DocumentTitle = "My Custom API Documentation";
    options.InjectStylesheet("/swagger-ui/custom.css");
    options.EnableDeepLinking();
});

app.UseStaticFiles();
```

Put your CSS file at `wwwroot/swagger-ui/custom.css`. `UseStaticFiles()` is needed to serve it.

### What is `EnableDeepLinking()`?

It gives each tag and operation its own URL. When you open one of those URLs, Swagger UI expands that section, which makes it easy to send a colleague straight to an endpoint.

## Opening Swagger UI Automatically

To open Swagger UI when you run the project, set `launchBrowser` and `launchUrl` in `Properties/launchSettings.json`:

```json
{
  "profiles": {
    "https": {
      "commandName": "Project",
      "dotnetRunMessages": true,
      "launchBrowser": true,
      "launchUrl": "swagger",
      "applicationUrl": "https://localhost:5001;http://localhost:5000",
      "environmentVariables": {
        "ASPNETCORE_ENVIRONMENT": "Development"
      }
    }
  }
}
```

## An Alternative: Scalar

Because the document is a standard one, you can use another viewer with it. [Scalar](https://scalar.com/) is a popular modern choice:

```bash
dotnet add package Scalar.AspNetCore
```

Add `using Scalar.AspNetCore;` at the top of the file, and this line next to `app.MapOpenApi()`:

```csharp
app.MapScalarApiReference(); // opens at /scalar
```

## Conclusion

In ASP.NET Core 10, two lines give you an OpenAPI 3.1 document, and one small package gives you Swagger UI. Add XML comments and typed results, and your documentation stays close to your code, where it is easiest to keep up to date.

The same description also helps when you [offer your API to AI assistants through an MCP server](/posts/building-mcp-server-dotnet-existing-api/).

Happy coding! 😊
