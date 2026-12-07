@echo off
chcp 65001 >nul
echo 正在为 CardDrill 手机联动服务放行 Windows 防火墙入站端口 TCP 5177...
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -Command "Start-Process '%~f0' -Verb RunAs"
  exit /b
)
netsh advfirewall firewall delete rule name="CardDrill Mobile Bridge (TCP 5177)" >nul 2>&1
netsh advfirewall firewall add rule name="CardDrill Mobile Bridge (TCP 5177)" dir=in action=allow protocol=TCP localport=5177 profile=any
if %errorlevel% equ 0 (
  echo.
  echo [成功] 已放行 TCP 5177 局域网入站端口！现在手机即可顺畅连接电脑。
) else (
  echo.
  echo [失败] 请右键以管理员身份运行本脚本。
)
echo.
pause
