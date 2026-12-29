---
layout: post
category: Technology
title: "Making Your Web API TLS 1.2 and TLS 1.3 Ready"
seoTitle: "Configure TLS 1.2 and 1.3 for .NET APIs"
author: Saheb Ansari
authorRole: Software Engineer
date: 2024-11-09
updated: 2026-12-30
excerpt: "Move .NET web APIs to TLS 1.2 and 1.3: what to change in .NET Framework and ASP.NET Core, how to test it, and how to fix connection errors."
---

> **Updated December 2026.** The first version of this article covered only .NET Framework, and its example still allowed TLS 1.0 and 1.1. This version leaves the old protocols out and adds TLS 1.3 and ASP.NET Core.

## What is TLS?

Transport Layer Security (TLS) protects data sent between a client and a server. When they connect, both sides agree on a version. If they have none in common, the connection fails.

| Version | Status |
| --- | --- |
| TLS 1.0 and 1.1 | Formally deprecated in 2021 by [RFC 8996](https://www.rfc-editor.org/rfc/rfc8996). Turn them off. |
| TLS 1.2 | Still secure when used with modern cipher suites. Keep it for compatibility. |
| TLS 1.3 | The current version, defined in 2018. It is faster to connect and drops the old, weak options. |

The goal for most APIs is simple: accept TLS 1.2 and 1.3, and nothing older.

## The Error You Will See

When a .NET Framework application calls a service that no longer accepts old versions, you usually get this:

```text
System.Net.WebException: The underlying connection was closed:
An unexpected error occurred on a send.
--->
System.IO.IOException: Unable to read data from the transport connection:
An existing connection was forcibly closed by the remote host.
--->
System.Net.Sockets.SocketException: An existing connection was forcibly closed by the remote host
```

The message does not mention TLS, which makes it hard to recognise. If the same URL opens in a browser but fails from your code, check the TLS version first.

## Outgoing Calls from .NET Framework

The best fix is to let Windows choose the version. That is the default when your application targets .NET Framework 4.7 or later, so retarget the project if you can:

```xml
<system.web>
  <compilation targetFramework="4.8" />
  <httpRuntime targetFramework="4.8" />
</system.web>
```

Check the `httpRuntime` value in particular. An old value there keeps the old network defaults, even when the project is compiled for a newer version.

Then search your code for `ServicePointManager.SecurityProtocol` and remove it. A line that was added years ago to turn on TLS 1.2 now stops the application from using TLS 1.3.

If you cannot retarget yet, set TLS 1.2 explicitly when the application starts, in `Global.asax`:

```csharp
protected void Application_Start()
{
    // Only for applications that cannot target .NET Framework 4.7 or later
    ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
}
```

Do not add `Tls` or `Tls11` to that line. This setting affects the calls your application **makes**. It does not change which versions your own API accepts.

## Incoming Requests on IIS

For an API hosted in IIS, Windows handles TLS, not your code. Turn off TLS 1.0 and 1.1 for the server in the Windows registry or through group policy, and test on a staging server first, because it affects every site on the machine.

TLS 1.3 needs Windows Server 2022 or later. On older servers, TLS 1.2 is the newest version you can offer.

## ASP.NET Core

ASP.NET Core also uses the operating system's defaults, so on an up-to-date server there may be nothing to change. If you want to be explicit when Kestrel handles HTTPS itself, set the versions in `Program.cs`:

```csharp
using System.Security.Authentication;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.ConfigureKestrel(options =>
{
    options.ConfigureHttpsDefaults(https =>
    {
        https.SslProtocols = SslProtocols.Tls12 | SslProtocols.Tls13;
    });
});
```

If the application runs behind IIS, Nginx or a cloud load balancer, that component handles TLS. Set the minimum version there instead.

`HttpClient` needs no setting for outgoing calls. It uses the operating system's defaults too.

## Test It

Use `curl` to check each version against your own server. The first two commands should connect, and the third should fail:

```bash
curl -sv --tlsv1.2 --tls-max 1.2 https://api.example.com/health
curl -sv --tlsv1.3 https://api.example.com/health
curl -sv --tlsv1.1 --tls-max 1.1 https://api.example.com/health
```

The third command can also fail because your own computer blocks TLS 1.1. For a public address, an online scanner such as [SSL Labs](https://www.ssllabs.com/ssltest/) checks the server without that problem.

## Checklist

1. Target .NET Framework 4.7 or later, or a supported version of .NET.
2. Remove old `ServicePointManager.SecurityProtocol` lines.
3. Turn off TLS 1.0 and 1.1 wherever HTTPS ends: IIS, Kestrel or the load balancer.
4. Tell the owners of older clients before you do it, because those clients will stop connecting.
5. Test every version, not only the one you expect to work.

TLS protects the connection, but it doesn't tell you who is calling. For that, see [API key and Basic authentication in ASP.NET Core 10](/posts/key-based-basic-authentication-aspnet-core-9/).
