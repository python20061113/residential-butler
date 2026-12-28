Option Explicit
Dim sh, fs, dir, mainScript, url, req, i, noOpen
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
dir = fs.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
mainScript = dir & "\main.mjs"
url = "http://127.0.0.1:4323/"
noOpen = False
If WScript.Arguments.Count > 0 Then
  If LCase(WScript.Arguments(0)) = "/noopen" Then noOpen = True
End If

Function Ready()
  On Error Resume Next
  Ready = False
  Set req = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  req.setTimeouts 500, 500, 500, 1000
  req.open "GET", url & "api/status", False
  req.send
  If Err.Number = 0 Then Ready = req.status = 200 And InStr(req.responseText, """app"":""residential-butler""") > 0
End Function

' Reuse the dedicated house service; never terminate a process by port.
If Not Ready() Then
  sh.Run "node.exe """ & mainScript & """", 0, False
End If

' Open the canonical address only after the house service is ready.
For i = 1 To 100
  If Ready() Then
    If Not noOpen Then sh.Run url
    WScript.Quit
  End If
  WScript.Sleep 200
Next

If Not noOpen Then MsgBox "Could not start the house on port 4323.", 48
WScript.Quit 1
