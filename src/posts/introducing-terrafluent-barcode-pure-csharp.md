---
layout: post
category: .NET
title: "Introducing TerraFluent.Barcode: Linear, 2D, and Postal Barcodes in Pure C#"
seoTitle: "TerraFluent.Barcode for .NET"
author: Saheb Ansari
authorRole: Architect
date: 2026-12-31
updated: 2027-01-01
excerpt: "Generate 20 linear, 2D, and postal barcodes in .NET as PNG, JPEG, or SVG with TerraFluent.Barcode, and read them back with its companion package."
---

Every time an invoice, shipping label, or event ticket needs a barcode in .NET, teams run into the same friction: a package that silently pulls in `System.Drawing.Common` (which breaks on Linux), a native wrapper that complicates Docker images, or a quick single-format helper that forces you to adopt a second library the moment someone asks for Data Matrix or PDF417.

**[TerraFluent.Barcode](https://terrafluent.dev/barcode/) 1.6.0** is the fifth package in the [TerraFluent](https://terrafluent.dev/) suite. It generates **20 linear, 2D, and postal symbologies** in pure managed C#—with **zero runtime dependencies**, no native binaries, and no installed system fonts required.

```bash
dotnet add package TerraFluent.Barcode
```

It sits alongside the other packages introduced in [Introducing TerraFluent](/posts/introducing-terrafluent-one-fluent-api-pdf-html-docx/) and [TerraFluent.Chart.Reporting](/posts/introducing-terrafluent-chart-reporting-svg-charts-dotnet/), and like all of them it is MIT licensed and independently installable.

## A Barcode in One Fluent Chain

```csharp
using TerraFluent.Barcode;

byte[] png = Barcodes.Code128("ABC-12345")
    .HumanReadableText()
    .ToPng();

string svg = Barcodes.QrCode("https://terrafluent.dev")
    .ErrorCorrection(QrErrorCorrectionLevel.H)
    .ModuleSize(6)
    .ToSvg();

Barcodes.Ean13("590123412345").Save("ean13.svg");
```

Every encoder and image writer—PNG, JPEG, and SVG—is implemented inside the library itself. Human-readable text underneath linear codes is drawn from embedded JetBrains Mono font outlines (SIL Open Font License), so labels look identical on Windows, Linux containers, macOS, and serverless functions with zero font packages installed.

## Twenty Symbologies Out of the Box

Rather than stopping at Code 128 and QR codes, TerraFluent.Barcode covers retail, logistics, warehousing, and postal formats under one API:

| Family | Supported symbologies |
| --- | --- |
| **Linear & retail** | Code 128, GS1-128, Code 39 (including Full ASCII), EAN-13, EAN-8, UPC-A (with EAN-2 and EAN-5 add-ons), Interleaved 2 of 5, ITF-14, Codabar |
| **GS1 DataBar** | Omnidirectional, Limited, Expanded |
| **2D matrix & stacked** | QR Code (versions 1–40, L/M/Q/H), Micro QR (M1–M4), rMQR (all 32 sizes), Data Matrix (ECC 200, square and rectangular), PDF417, Aztec (compact and full-range), MaxiCode (modes 2–6, drawn as hexagons) |
| **Postal** | USPS Intelligent Mail four-state barcode (IMb) |

Quiet zones, check digits, and default module sizes follow each standard out of the box—so you do not have to look up whether EAN-13 needs 7× or 11× quiet-zone padding before sending a label to a warehouse scanner.

## PNG, JPEG, or SVG—Returned Where You Need It

The same barcode definition exports to every common .NET destination:

```csharp
var qr = Barcodes.QrCode("https://terrafluent.dev");

byte[] png     = qr.ToPng();
byte[] jpeg    = qr.JpegQuality(95).ToJpeg();
string base64  = qr.ToBase64();
string dataUri = qr.ToDataUri(BarcodeImageFormat.Svg);

// Stream straight into an ASP.NET Core response:
await qr.WriteToAsync(response.Body, BarcodeImageFormat.Png);
```

- **SVG** stays crisp in print-ready HTML reports, browser pages, and email templates that accept inline vector markup.
- **PNG and JPEG** drop straight into PDFs, Word documents, thermal printer pipelines, and `<img>` elements.
- **Data URIs and Base64** remove temporary files when embedding images directly into HTML or JSON responses.
- **Streams (sync and async)** avoid extra copies when piping straight to HTTP responses or blob storage.

## Branded QR Codes That Still Scan

If you generate QR codes for customer-facing documents or packaging, a plain black square is not always what the design calls for. TerraFluent.Barcode supports styled modules, eye shapes, eye colors, gradients (horizontal, vertical, diagonal, and radial), and centered PNG logos across every output format—while keeping each module's center where scanners sample it and checking colors for scanner contrast:

```csharp
string svg = Barcodes.QrCode("https://terrafluent.dev")
    .ModuleSize(8)
    .ModuleStyle(QrModuleStyle.Dots)
    .EyeStyle(QrEyeStyle.Circle)
    .Gradient("#1A3C8F", "#7B1FA2", GradientDirection.Diagonal)
    .Logo(File.ReadAllBytes("logo.png"), scale: 0.25)
    .ToSvg();

// Pill-shaped bars for linear codes:
Barcodes.Code128("ABC-12345").RoundedBars()
    .Gradient("#0D47A1", "#7B1FA2", GradientDirection.Horizontal);
```

For structured phone-camera actions, the built-in `QrPayload` helper escapes and validates payloads for Wi-Fi networks, vCard contacts, links, email, SMS, phone calls, and GS1 Digital Link URIs. Pass the resulting string straight to `Barcodes.QrCode(...)`.

## Built for Production: DI, Validation, and Size Guards

Two small details make a big difference when barcode generation sits behind a public endpoint:

**Dependency injection via `IBarcodeGenerator`:** register shared defaults once and inject the interface wherever you generate labels:

```csharp
services.AddSingleton<IBarcodeGenerator>(new BarcodeGenerator(new BarcodeOptions
{
    ModuleSize = 3,
    HumanReadableText = true,
}));

public class LabelController(IBarcodeGenerator barcodes) : ControllerBase
{
    [HttpGet("labels/{sku}.png")]
    public IActionResult Get(string sku) =>
        File(barcodes.Generate(BarcodeType.Code128, sku), "image/png");
}
```

**Validation and size caps:** a bad check digit throws a clear `ArgumentException` as soon as you pass the value in (since 1.6.0; earlier versions throw when you render), instead of printing an unscannable label, and `ImageSizeLimit` caps rendered pixel dimensions when module size or content comes from untrusted input:

```csharp
try
{
    Barcodes.Ean13("5901234123458");
}
catch (ArgumentException ex)
{
    // "Invalid EAN-13 check digit: '8' should be '7'."
}

byte[] png = Barcodes.QrCode(userText)
    .ModuleSize(userModuleSize)
    .ImageSizeLimit(4_000_000)
    .ToPng();
```

## Reading Barcodes Back

Generating codes is only half the workflow in automated tests and document pipelines. `TerraFluent.Barcode.Reader`, a separate package that depends only on the core library, decodes PNG and JPEG images and photos in the same process—useful both for verifying generated labels in CI and for extracting values from uploaded scans:

```bash
dotnet add package TerraFluent.Barcode.Reader
```

```csharp
using TerraFluent.Barcode.Reader;

BarcodeResult? result = BarcodeReader.ReadFile("label.png");
Console.WriteLine($"{result?.Type}: {result?.Text}");

var options = new BarcodeReaderOptions
{
    Formats = [BarcodeType.QrCode, BarcodeType.DataMatrix],
    TryHarder = true,
};
byte[] photo = File.ReadAllBytes("photo.jpg");
foreach (var code in BarcodeReader.ReadAll(photo, options))
    Console.WriteLine(code.Gs1Text ?? code.Text);
```

## Companion Packages for ASP.NET Core and MCP

The core package stays focused and dependency-free, while two more companion packages wire it into common .NET hosts:

- **`TerraFluent.Barcode.AspNetCore`** adds `AddBarcodes` and `MapBarcodes` for ready-made barcode endpoints with size limits, ETags, and caching headers, plus `IResult` helpers for Minimal APIs/controllers and a Razor tag helper. It targets .NET 10.
- **`TerraFluent.Barcode.Mcp`** is a Model Context Protocol server distributed as a .NET tool (`terrafluent-barcode-mcp`), giving assistants such as Claude Desktop, VS Code, and Cursor tools to generate any of the 20 supported barcodes or a styled QR code as PNG, JPEG, SVG, Base64, or a data URI, and to read codes back from an image. It runs locally over stdio. (If you plan to expose an MCP server over HTTP, see [Securing an ASP.NET Core MCP Server](/posts/securing-aspnet-core-mcp-server/) for API key auth, rate limiting, and input validation.)

## How It Compares

.NET already has well-established barcode libraries, so the right choice depends on what you need. The facts below were checked against NuGet and each project's own documentation on January 1, 2027.

| | TerraFluent.Barcode | QRCoder | ZXing.Net |
| --- | --- | --- | --- |
| **Licence** | MIT | MIT | Apache-2.0 |
| **Latest version** | 1.6.0 | 1.10.0 | 0.16.11 |
| **Symbologies** | 20 (linear, 2D, postal) | QR Code and Micro QR | Broad linear & 2D |
| **Read + write** | Yes (reading via the `TerraFluent.Barcode.Reader` package) | Write only | Yes |
| **Zero runtime deps** | **Yes** (`netstandard2.0` + `net10.0`) | Pulls `System.Drawing.Common` on .NET 5+ and `netstandard2.0` | Yes for the core on .NET 5+; bitmap input and output use bindings (e.g. `ZXing.Windows.Compatibility`) |
| **Native binaries** | No | No, but the GDI+ renderers need Windows | Depends on the chosen binding |
| **Output formats** | PNG, JPEG, SVG (+ streams, Base64, data URI) | PNG, SVG, ASCII, PDF, PostScript, etc. | Pixel data and SVG; bitmaps via bindings |

- **Pick QRCoder when:** you only need QR or Micro QR codes and want a mature, widely adopted single-purpose library.
- **Pick ZXing.Net when:** you need battle-tested decoding across a long history of camera edge cases or already use its bindings.
- **Pick TerraFluent.Barcode when:** you want one MIT-licensed, zero-dependency package covering 20 linear/2D/postal codes (including Micro QR, rMQR, MaxiCode, GS1 DataBar, and USPS IMb), built-in PNG/JPEG/SVG output with embedded font outlines, Native AOT support on `net10.0`, and optional ASP.NET Core / MCP integration.

## Target Frameworks & Getting Started

`TerraFluent.Barcode` targets **`netstandard2.0`** and **`net10.0`**, so it works across .NET Framework 4.6.1+, .NET Core 2.0+, Mono, Unity, and every modern .NET release. The `net10.0` build is trimming and Native AOT compatible, and the assembly is strong-named.

```bash
dotnet add package TerraFluent.Barcode
```

- 📦 **NuGet:** [`TerraFluent.Barcode`](https://www.nuget.org/packages/TerraFluent.Barcode)
- 📄 **Docs:** [terrafluent.dev/barcode](https://terrafluent.dev/barcode/)
- 💻 **Source:** [github.com/sahebansari/TerraFluent.Barcode](https://github.com/sahebansari/TerraFluent.Barcode)
- 📜 **Release notes:** [terrafluent.dev/releases](https://terrafluent.dev/releases/)

To see how it fits into multi-format reports alongside PDF, HTML, DOCX, and SVG charts, check out the [TerraFluent case study](/projects/terrafluent/). If there is a symbology or output option you need that isn't there yet, open an issue on GitHub or leave a comment below.
