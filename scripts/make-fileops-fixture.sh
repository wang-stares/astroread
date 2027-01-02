#!/usr/bin/env bash
# 重建文件操作集成测试夹具（test-files/_fileops），每次运行 Electron 回归前执行。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FX="$ROOT/test-files/_fileops"
rm -rf "$FX"
mkdir -p "$FX/folder-to-rename" "$FX/folder-to-move/inner" "$FX/delete-folder" "$FX/dest"
printf 'rename target\n' > "$FX/rename-me.txt"
printf 'KEEP\n' > "$FX/keep.txt"
printf 'conflict source\n' > "$FX/conflict.txt"
printf 'move target\n' > "$FX/move-me.txt"
printf 'delete target\n' > "$FX/delete-me.txt"
printf 'inside renamed\n' > "$FX/folder-to-rename/inside.txt"
printf 'folder note\n' > "$FX/folder-to-move/note.txt"
printf 'inner child\n' > "$FX/folder-to-move/inner/child.txt"
printf 'inside deleted\n' > "$FX/delete-folder/inside.txt"
printf 'DEST-CONFLICT\n' > "$FX/dest/conflict.txt"
echo "fileops fixture ready: $FX"
