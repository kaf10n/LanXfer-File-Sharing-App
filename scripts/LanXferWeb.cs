// LanXfer Web launcher for Windows.
// Opens the fixed iPhone Safari web edition in a Microsoft Edge app window,
// falling back to the default browser. Built with the in-box .NET Framework
// csc.exe; no URL arguments are accepted and nothing is downloaded at runtime.

using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class LanXferWeb
{
    private const string Url = "https://kaf10n.github.io/LanXfer-File-Sharing-App/";

    // Exit codes (used by --check and by the launch path).
    private const int ExitEdge = 0;          // Edge app window available/used
    private const int ExitFallback = 1;      // default browser fallback
    private const int ExitNoBrowser = 2;     // nothing to open the URL with
    private const int ExitLaunchFailed = 3;  // process start failed

    private const uint AttachParentProcess = 0xFFFFFFFF;
    private const string EdgeRelativePath = @"Microsoft\Edge\Application\msedge.exe";

    // Dedicated, persistent Edge profile for the app window. Keeping it apart
    // from the daily browsing profile means browser extensions (for example
    // AdGuard) cannot raise update popups over the LanXfer app window. Edge
    // creates the folder itself on first launch.
    private static string ProfilePath()
    {
        return Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "LanXfer",
            "WebProfile");
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AttachConsole(uint dwProcessId);

    [STAThread]
    private static int Main(string[] args)
    {
        bool check = Array.Exists(
            args,
            a => string.Equals(a, "--check", StringComparison.OrdinalIgnoreCase));

        string edge = FindEdge();

        if (check)
        {
            AttachToParentConsole();
            Console.WriteLine("LanXfer web launcher check");
            Console.WriteLine("URL:  " + Url);
            Console.WriteLine("Profile: " + ProfilePath());

            if (edge != null)
            {
                Console.WriteLine("Edge: " + edge);
                Console.WriteLine("Mode: Edge app window");
                return ExitEdge;
            }

            Console.WriteLine("Edge: not found under Program Files");
            if (HasDefaultBrowser())
            {
                Console.WriteLine("Mode: default browser fallback");
                return ExitFallback;
            }

            Console.WriteLine("Mode: no https handler registered");
            return ExitNoBrowser;
        }

        if (edge != null && TryStart(edge, EdgeArguments(), false))
            return ExitEdge;

        if (TryStart(Url, "", true))
            return ExitFallback;

        MessageBox.Show(
            "Could not open " + Url + " in Microsoft Edge or a web browser.",
            "LanXfer",
            MessageBoxButtons.OK,
            MessageBoxIcon.Error);
        return ExitLaunchFailed;
    }

    // Edge app window on the dedicated profile. The --user-data-dir value is
    // quoted so a LocalApplicationData path containing spaces survives intact.
    private static string EdgeArguments()
    {
        return "--user-data-dir=\"" + ProfilePath() + "\""
            + " --no-first-run"
            + " --no-default-browser-check"
            + " --window-size=1100,800"
            + " --app=" + Url;
    }

    // Microsoft Edge ships under Program Files (x64 or x86 depending on host).
    private static string FindEdge()
    {
        string[] roots =
        {
            Environment.GetEnvironmentVariable("ProgramFiles"),
            Environment.GetEnvironmentVariable("ProgramFiles(x86)"),
            Environment.GetEnvironmentVariable("ProgramW6432"),
        };

        foreach (string root in roots)
        {
            if (string.IsNullOrEmpty(root))
                continue;

            string path = Path.Combine(root, EdgeRelativePath);
            if (File.Exists(path))
                return path;
        }

        return null;
    }

    // Resolve the registered https handler without launching it.
    private static bool HasDefaultBrowser()
    {
        try
        {
            using (RegistryKey choice = Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice"))
            {
                string progId = choice == null ? null : choice.GetValue("ProgId") as string;
                if (string.IsNullOrEmpty(progId))
                    return false;

                using (RegistryKey command = Registry.ClassesRoot.OpenSubKey(
                    progId + @"\shell\open\command"))
                {
                    return command != null;
                }
            }
        }
        catch (Exception)
        {
            return false;
        }
    }

    private static bool TryStart(string fileName, string arguments, bool useShellExecute)
    {
        try
        {
            var info = new ProcessStartInfo(fileName, arguments);
            info.UseShellExecute = useShellExecute;
            using (Process.Start(info))
            {
                return true;
            }
        }
        catch (Exception)
        {
            return false;
        }
    }

    // A /target:winexe process has no console; --check borrows the caller's.
    private static void AttachToParentConsole()
    {
        if (!AttachConsole(AttachParentProcess))
            return;

        var stdout = new StreamWriter(Console.OpenStandardOutput()) { AutoFlush = true };
        Console.SetOut(stdout);
    }
}
