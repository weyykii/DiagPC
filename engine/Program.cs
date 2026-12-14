using System.Diagnostics;
using System.Management;
using System.Runtime.Versioning;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

Console.OutputEncoding = new UTF8Encoding(false);
try
{
    object result = args.Single() switch
    {
        "cpu" => Benchmarks.Hash(),
        "ram" => Benchmarks.Copy(),
        "disk" when OperatingSystem.IsWindows() => Benchmarks.Disk(),
        "hardware" when OperatingSystem.IsWindows() => Hardware.Read(),
        "sensors" when OperatingSystem.IsWindows() => Hardware.Sensor(),
        "firmware" when OperatingSystem.IsWindows() => Firmware(),
        "repair" when OperatingSystem.IsWindows() => Repair(),
        _ => throw new ArgumentException()
    };
    Console.WriteLine(JsonSerializer.Serialize(result));
}
catch (Exception error)
{
    Console.Error.WriteLine(error.GetType().Name);
    Environment.ExitCode = 1;
}

// No command, path or data from the renderer is passed to the elevated process.
// A fixed exit-code protocol returns only Secure Boot and TPM status.
[SupportedOSPlatform("windows")]
static object Firmware()
{
    const string script = """
        $state = 64
        try {
            if (Confirm-SecureBootUEFI -ErrorAction Stop) { $state += 1 } else { $state += 2 }
        } catch {}
        try {
            $tpm = Get-Tpm -ErrorAction Stop
            if ($tpm.TpmReady) { $state += 4 }
            elseif ($tpm.TpmPresent) { $state += 8 }
            elseif ($tpm.TpmPresent -eq $false) { $state += 12 }
        } catch {}
        exit $state
        """;
    string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
    using var process = Process.Start(new ProcessStartInfo {
        FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
        Arguments = "-NoProfile -NonInteractive -EncodedCommand " + encoded,
        WorkingDirectory = Environment.SystemDirectory,
        UseShellExecute = true,
        Verb = "runas",
        WindowStyle = ProcessWindowStyle.Hidden
    }) ?? throw new InvalidOperationException();
    process.WaitForExit();
    int code = process.ExitCode;
    if (code < 64 || code > 78) throw new InvalidOperationException();
    bool? secureBoot = (code & 3) switch { 1 => true, 2 => false, _ => null };
    string? tpm = (code & 12) switch { 4 => "ready", 8 => "present", 12 => "absent", _ => null };
    return new { secureBoot, tpm };
}

// Only the Windows utility receives elevated privileges. Never elevate the UI.
[SupportedOSPlatform("windows")]
static object Repair()
{
    using var process = Process.Start(new ProcessStartInfo {
        FileName = Path.Combine(Environment.SystemDirectory, "Dism.exe"),
        Arguments = "/Online /Cleanup-Image /RestoreHealth /LimitAccess",
        WorkingDirectory = Environment.SystemDirectory,
        UseShellExecute = true,
        Verb = "runas"
    }) ?? throw new InvalidOperationException();
    process.WaitForExit();
    return new { code = process.ExitCode };
}

[SupportedOSPlatform("windows")]
static class Hardware
{
    static List<Dictionary<string, object?>> Query(string scope, string query)
    {
        try
        {
            using var searcher = new ManagementObjectSearcher(scope, query);
            using var rows = searcher.Get();
            return rows.Cast<ManagementObject>().Select(row =>
                row.Properties.Cast<PropertyData>().ToDictionary(p => p.Name, p => (object?)p.Value)
            ).ToList();
        }
        catch (Exception e) when (e is ManagementException or UnauthorizedAccessException or System.Runtime.InteropServices.COMException)
        {
            return [];
        }
    }

    public static object Read()
    {
        var tpm = Query(@"root\CIMV2\Security\MicrosoftTpm", "SELECT SpecVersion FROM Win32_Tpm").FirstOrDefault();
        var cpu = Query(@"root\CIMV2", "SELECT Name, NumberOfCores, NumberOfLogicalProcessors FROM Win32_Processor");
        var memory = Query(@"root\CIMV2", "SELECT Capacity, ConfiguredClockSpeed FROM Win32_PhysicalMemory");
        var drives = Query(@"root\CIMV2", "SELECT Index, SerialNumber, Model FROM Win32_DiskDrive");
        return new { cpu, memory, drives, tpm };
    }

    // Read an existing provider only when requested. No driver installation.
    public static object Sensor()
    {
        var sensors = Query(@"root\LibreHardwareMonitor",
            "SELECT Name, Value, Identifier FROM Sensor WHERE SensorType='Temperature'");
        var package = sensors.FirstOrDefault(row => row["Name"] as string == "CPU Package"
            && row["Identifier"]?.ToString()?.Contains("cpu", StringComparison.OrdinalIgnoreCase) == true);
        return new { celsius = package?["Value"] };
    }
}

static class Benchmarks
{
    const int MiB = 1024 * 1024;

    static object Measure(Action work, int bytes, string unit)
    {
        work();
        var timer = Stopwatch.StartNew();
        long processed = 0;
        do
        {
            work();
            processed += bytes;
        } while (timer.ElapsedMilliseconds < 2500);
        return new { value = Math.Round(processed / timer.Elapsed.TotalSeconds / MiB, 1), unit };
    }

    public static object Hash()
    {
        var data = RandomNumberGenerator.GetBytes(4 * MiB);
        return Measure(() => SHA256.HashData(data), data.Length, "Mio/s");
    }

    public static object Copy()
    {
        var source = RandomNumberGenerator.GetBytes(128 * MiB);
        var target = new byte[source.Length];
        return Measure(() => source.CopyTo(target, 0), source.Length, "Mio/s");
    }

    public static object Disk()
    {
        var path = Path.Combine(Path.GetTempPath(), Path.GetRandomFileName());
        var volume = Path.GetPathRoot(path) ?? throw new IOException();
        var drive = new DriveInfo(volume);
        if (drive.DriveType != DriveType.Fixed || drive.AvailableFreeSpace < 1024L * MiB)
            throw new IOException();
        var buffer = RandomNumberGenerator.GetBytes(4 * MiB);
        using var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None,
            1, FileOptions.WriteThrough | FileOptions.DeleteOnClose);
        var timer = Stopwatch.StartNew();
        for (int i = 0; i < 32; i++) file.Write(buffer);
        file.Flush(true);
        return new { value = Math.Round(128 / timer.Elapsed.TotalSeconds, 1), unit = "Mio/s · " + volume };
    }
}
