' Launch a command completely hidden (SW_HIDE = 0) and detached (WaitOnReturn = False)
' via GUI-subsystem wscript.exe so Windows never flashes a black console window.
Set shell = CreateObject("WScript.Shell")
Dim cmd, i, arg
cmd = ""
For i = 0 To WScript.Arguments.Count - 1
  arg = Replace(WScript.Arguments(i), """", """""")
  If i > 0 Then cmd = cmd & " "
  cmd = cmd & """" & arg & """"
Next
If cmd <> "" Then shell.Run cmd, 0, False
