@echo off
chcp 65001 >nul
title TerraTrace 3D 地球旅行足迹
cd /d "%~dp0"

if exist "D:\Python\python.exe" (
    echo [TerraTrace] 使用 D:\Python\python.exe 启动服务...
    "D:\Python\python.exe" server.py --port 8765 --open
) else (
    echo [TerraTrace] 使用系统 Python 启动服务...
    python server.py --port 8765 --open
)
pause
