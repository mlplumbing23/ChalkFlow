' Runs the ChalkFlow server with no console window.
'   wscript chalkflow.vbs          start the server in the background (used at Windows sign-in);
'                                  output goes to data\server.log
'   wscript chalkflow.vbs --open   open the app window, starting the server first if it isn't running
'                                  (used by the Desktop / Start menu shortcuts)
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
shell.CurrentDirectory = root
If Not fso.FolderExists(root & "\data") Then fso.CreateFolder(root & "\data")

If WScript.Arguments.Count > 0 Then
  ' No log redirect here: the background server keeps data\server.log open, and a second
  ' writer would make cmd skip the command.
  shell.Run "node server.js " & WScript.Arguments(0), 0, False
Else
  shell.Run "cmd /c node server.js >> """ & root & "\data\server.log"" 2>&1", 0, False
End If
