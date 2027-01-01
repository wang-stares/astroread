; 星阅 AstroRead Windows 安装程序（NSIS 3，Unicode）
; 由 scripts/pack-installer.js 调用：
;   makensis -DPRODUCT_VERSION=0.10.0 -DSOURCE_DIR=... -DOUTFILE=... -DICON_FILE=... scripts/installer.nsi

Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!ifndef PRODUCT_VERSION
  !define PRODUCT_VERSION "0.10.0"
!endif
!ifndef SOURCE_DIR
  !error "SOURCE_DIR 未定义"
!endif
!ifndef OUTFILE
  !define OUTFILE "AstroRead-${PRODUCT_VERSION}-Windows-x64-Setup.exe"
!endif
!ifndef ICON_FILE
  !define ICON_FILE "..\assets\icon.ico"
!endif

!define APP_NAME "星阅 AstroRead"
!define EXE_NAME "星阅.exe"
!define APP_PUBLISHER "望满天星辰"
!define APP_URL "https://github.com/wang-stares/astroread"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AstroRead"
!define INSTALL_REG "Software\AstroRead"
!define DEFAULT_INSTALL_DIR "$LOCALAPPDATA\Programs\AstroRead"

Name "${APP_NAME}"
OutFile "${OUTFILE}"
InstallDir "${DEFAULT_INSTALL_DIR}"
InstallDirRegKey HKCU "${INSTALL_REG}" "InstallDir"
RequestExecutionLevel user
ShowInstDetails show
ShowUnInstDetails show
BrandingText "${APP_NAME} ${PRODUCT_VERSION} · ${APP_PUBLISHER}"
Icon "${ICON_FILE}"
UninstallIcon "${ICON_FILE}"

VIProductVersion "${PRODUCT_VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=2052 "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey /LANG=2052 "FileDescription" "${APP_NAME} 安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "${PRODUCT_VERSION}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${PRODUCT_VERSION}"
VIAddVersionKey /LANG=2052 "LegalCopyright" "Copyright (c) 2026 ${APP_PUBLISHER} (https://github.com/wang-stares)"
VIAddVersionKey /LANG=2052 "OriginalFilename" "AstroRead-${PRODUCT_VERSION}-Windows-x64-Setup.exe"

SetCompressor /SOLID lzma
SetCompressorDictSize 64

!define MUI_ABORTWARNING
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_WELCOMEPAGE_TITLE "${APP_NAME} 安装向导"
!define MUI_WELCOMEPAGE_TEXT "一个窗口，读懂所有文件。$\r$\n$\r$\n星阅 AstroRead ${PRODUCT_VERSION} 是本地离线的 Windows 万能文件阅读器，支持 300+ 种格式：文档、表格、演示、PDF、EPUB、OFD、图片、实况照片、动态照片、压缩包与常见音视频。$\r$\n$\r$\n本程序将安装到当前用户目录，不需要管理员权限。点击「下一步」继续。"
!define MUI_DIRECTORYPAGE_TEXT_TOP "选择安装位置。默认安装到当前用户目录，不需要管理员权限；也可以点击「浏览」更换文件夹。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE_NAME}"
!define MUI_FINISHPAGE_RUN_TEXT "立即运行 ${APP_NAME}"
!define MUI_FINISHPAGE_LINK "项目主页：github.com/wang-stares/astroread"
!define MUI_FINISHPAGE_LINK_LOCATION "${APP_URL}"
!define MUI_UNCONFIRMPAGE_TEXT_TOP "即将从你的电脑中卸载 ${APP_NAME}。"
!define MUI_UNCONFIRMPAGE_TEXT_LOCATION "卸载前请先关闭正在运行的星阅 AstroRead。点击「卸载」继续。"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

Section "安装 ${APP_NAME}" InstallSection
  SectionIn RO
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${SOURCE_DIR}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; 桌面与开始菜单快捷方式
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${EXE_NAME}" "" "$INSTDIR\${EXE_NAME}" 0
  CreateDirectory "$SMPROGRAMS"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}.lnk" "$INSTDIR\${EXE_NAME}" "" "$INSTDIR\${EXE_NAME}" 0
  CreateShortCut "$SMPROGRAMS\卸载 ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\Uninstall.exe" 0

  ; 写入「设置 → 应用」卸载信息
  WriteRegStr HKCU "${INSTALL_REG}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${PRODUCT_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\${EXE_NAME},0"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" "$\"$INSTDIR\Uninstall.exe$\""
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" "$\"$INSTDIR\Uninstall.exe$\" /S"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "URLInfoAbout" "${APP_URL}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "HelpLink" "${APP_URL}/issues"
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" "$0"

  DetailPrint "安装完成：$INSTDIR"
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ; 清理开机自启动项（与主进程 LOGIN_ITEM_NAME 保持一致）
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_NAME}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${APP_NAME}"
  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\卸载 ${APP_NAME}.lnk"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  DeleteRegKey HKCU "${INSTALL_REG}"
  RMDir /r "$INSTDIR"
SectionEnd