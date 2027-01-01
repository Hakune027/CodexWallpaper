using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("CodexWallpaper · 非官方壁纸启动器")]
[assembly: System.Reflection.AssemblyProduct("CodexWallpaper")]
[assembly: System.Reflection.AssemblyDescription("Portable wallpaper launcher for the installed desktop app")]
[assembly: System.Reflection.AssemblyVersion("1.0.1.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.1.0")]

[ComImport,Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")]
class ActivationManager {}
[ComImport,Guid("2e941141-7f97-4756-ba1d-9decde894a3d"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IActivate {
    [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)]string app,
        [MarshalAs(UnmanagedType.LPWStr)]string args, uint flags, out uint pid);
}
static class Launcher {
    const string Family="OpenAI.Codex_2p2nqsd0c76g0";
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern int GetPackageFamilyName(IntPtr process,ref uint length,StringBuilder name);
    static bool Official(Process p){
        try {
            uint size=256;
            var name=new StringBuilder((int)size);
            return GetPackageFamilyName(p.Handle,ref size,name)==0 && name.ToString()==Family;
        } catch {return false;}
    }
    static bool Running(){
        int self=Process.GetCurrentProcess().Id;
        foreach(string name in new[]{"ChatGPT","Codex"}){
            foreach(var p in Process.GetProcessesByName(name)){
                using(p){
                    if(p.Id==self || !Official(p))continue;
                    if(p.MainModule.FileName.Replace('/','\\').IndexOf(@"\app\resources\",StringComparison.OrdinalIgnoreCase)<0)return true;
                }
            }
        }
        return false;
    }
    static void StopOfficial(){
        int self=Process.GetCurrentProcess().Id;
        foreach(string name in new[]{"ChatGPT","Codex"}){
            foreach(var p in Process.GetProcessesByName(name)){
                using(p){
                    try{
                        if(p.Id==self || !Official(p))continue;
                        if(p.MainModule.FileName.Replace('/','\\').IndexOf(@"\app\resources\",StringComparison.OrdinalIgnoreCase)>=0)continue;
                        p.CloseMainWindow();
                    }catch{}
                }
            }
        }
        for(int i=0;i<10 && Running();i++)Thread.Sleep(200);
        if(!Running())return;
        foreach(string name in new[]{"ChatGPT","Codex"}){
            foreach(var p in Process.GetProcessesByName(name)){
                using(p){
                    try{
                        if(p.Id==self || !Official(p))continue;
                        if(p.MainModule.FileName.Replace('/','\\').IndexOf(@"\app\resources\",StringComparison.OrdinalIgnoreCase)>=0)continue;
                        p.Kill();
                    }catch{}
                }
            }
        }
        for(int i=0;i<30 && Running();i++)Thread.Sleep(200);
    }
    static int NewPort(){
        var s=new TcpListener(IPAddress.Loopback,0);
        s.ExclusiveAddressUse=true;
        try{s.Start();return ((IPEndPoint)s.LocalEndpoint).Port;}finally{s.Stop();}
    }
    // Only accept a loopback listener owned by the activated package's process.
    static bool Bound(int port,int pid){
        var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"netstat.exe"),"-ano -p tcp"){
            CreateNoWindow=true,UseShellExecute=false,RedirectStandardOutput=true};
        using(var p=Process.Start(info)){
            var lines=p.StandardOutput.ReadToEnd().Split('\n');
            p.WaitForExit();
            foreach(string line in lines){
                string[] cols=line.Split((char[])null,StringSplitOptions.RemoveEmptyEntries);
                if(cols.Length==5 && cols[1]=="127.0.0.1:"+port && cols[2]=="0.0.0.0:0" && cols[4]==pid.ToString())return true;
            }
        }
        return false;
    }
    static void Notify(string message){
        MessageBox.Show(message,"CodexWallpaper",MessageBoxButtons.OK,MessageBoxIcon.Information);
    }
    [STAThread] static int Main(string[] args){
        try{
            string dir=AppDomain.CurrentDomain.BaseDirectory;
            try{
                foreach(string stale in Directory.GetFiles(dir,".cw-build-previous*.tmp")){
                    try{File.Delete(stale);}catch{}
                }
            }catch{}
            string node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
            if(!File.Exists(node)){
                foreach(string item in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){
                    string path=item.Trim().Trim('"');
                    if(!Path.IsPathRooted(path))continue;
                    string candidate=Path.Combine(path,"node.exe");
                    if(File.Exists(candidate)){node=candidate;break;}
                }
            }
            if(!File.Exists(Path.Combine(dir,"src","run.mjs")))throw new Exception("请将启动器与 src 文件夹放在同一个目录。");
            if(!File.Exists(node))throw new Exception("请安装 Node.js 22.13 或更高版本，并重新运行 install.cmd。");
            if(args.Length==1 && args[0]=="--check")return Running()?10:0;
            bool first,restart=false;
            using(var gate=new Mutex(true,@"Local\CodexWallpaper.Launcher",out first)){
                var activation=(IActivate)new ActivationManager();
                uint pid;
                if(!first){
                    Marshal.ThrowExceptionForHR(activation.ActivateApplication(Family+"!App","",0,out pid));
                    return 0;
                }
                int port=0;
                bool resume=args.Length==3 && args[0]=="--resume";
                if(resume){
                    if(!uint.TryParse(args[1],out pid)||!int.TryParse(args[2],out port)||port<1024||port>65535)return 2;
                }else{
                    if(Running()){
                        Notify("桌面应用已在运行。请保存工作，等待任务结束后完全退出 Codex / ChatGPT（包括托盘），再打开项目文件夹里的 ChatGPT.exe。");
                        return 1;
                    }
                    port=NewPort();
                    Marshal.ThrowExceptionForHR(activation.ActivateApplication(Family+"!App",
                    "--remote-debugging-address=127.0.0.1 --remote-debugging-port="+port,0,out pid));
                }
                using(var app=Process.GetProcessById((int)pid)){
                    if(!Official(app) || (app.ProcessName!="ChatGPT" && app.ProcessName!="Codex") || app.MainModule.FileName.IndexOf(@"\resources\",StringComparison.OrdinalIgnoreCase)>=0)throw new Exception("无法确认桌面应用身份，已取消壁纸加载。");
                    bool found=false;
                    for(int i=0;i<45 && !app.HasExited;i++){
                        Thread.Sleep(800);
                        if(Bound(port,app.Id)){found=true;break;}
                    }
                    if(!found)throw new Exception("未找到本机调试接口。请先完全退出应用再试。若仍失败，当前版本可能不支持此启动方式。");
                    var info=new ProcessStartInfo(node,"\""+Path.Combine(dir,"src","run.mjs")+"\" "+port+" "+pid){
                        CreateNoWindow=true,UseShellExecute=false,WorkingDirectory=dir};
                    info.EnvironmentVariables["NODE_USE_ENV_PROXY"]="0";
                    info.EnvironmentVariables["CW_RESTART_CAPABLE"]="1";
                    using(var helper=Process.Start(info)){
                        helper.WaitForExit();
                        if(helper.ExitCode==42){
                            restart=true;
                        }else if(helper.ExitCode!=0 && !app.HasExited){
                            Notify("未能加载壁纸。请确认已打开主窗口。若已更新客户端，界面结构可能需要重新适配。");
                        }
                    }
                }
                if(restart)StopOfficial();
                gate.ReleaseMutex();
                GC.KeepAlive(gate);
            }
            if(restart){
                string exe=Path.Combine(dir,"ChatGPT.exe");
                if(File.Exists(exe))Process.Start(new ProcessStartInfo(exe){WorkingDirectory=dir,UseShellExecute=false});
            }
            return 0;
        }catch(Exception e){Notify(e.Message);return 1;}
    }
}
