"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";

interface FolderPickerProps {
  folders: string[];
  value: string | null;
  onChange: (folder: string | null) => void;
  disabled?: boolean;
}

export function FolderPicker({
  folders,
  value,
  onChange,
  disabled = false,
}: FolderPickerProps) {
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const visibleFolders = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];

    for (const folder of folders) {
      const trimmed = folder.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        list.push(trimmed);
      }
    }

    for (const folder of customFolders) {
      const trimmed = folder.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        list.push(trimmed);
      }
    }

    if (value) {
      const trimmed = value.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        list.push(trimmed);
      }
    }

    return list;
  }, [folders, customFolders, value]);

  function openNewFolderInput() {
    if (disabled) {
      return;
    }
    setIsAdding(true);
    setNewFolderName("");
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  }

  function handleConfirmNewFolder() {
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setIsAdding(false);
      setNewFolderName("");
      return;
    }

    setCustomFolders((prev) =>
      prev.includes(trimmed) ? prev : [...prev, trimmed],
    );
    onChange(trimmed);
    setIsAdding(false);
    setNewFolderName("");
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      handleConfirmNewFolder();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setIsAdding(false);
      setNewFolderName("");
    }
  }

  return (
    <div>
      <p className="text-sm font-bold tracking-tight text-foreground">폴더</p>

      <div className="no-scrollbar mt-2.5 flex items-center gap-2 overflow-x-auto pb-0.5">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(null)}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors disabled:opacity-40 ${
            value === null
              ? "border-tomato bg-tomato font-semibold text-white"
              : "border-line bg-background font-medium text-foreground"
          }`}
        >
          없음
        </button>

        {visibleFolders.map((folder) => {
          const isSelected = value === folder;
          return (
            <button
              key={folder}
              type="button"
              disabled={disabled}
              onClick={() => onChange(folder)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors disabled:opacity-40 ${
                isSelected
                  ? "border-tomato bg-tomato font-semibold text-white"
                  : "border-line bg-background font-medium text-foreground"
              }`}
            >
              {folder}
            </button>
          );
        })}

        {isAdding ? (
          <div className="flex shrink-0 items-center gap-1 rounded-full border border-tomato bg-background py-0.5 pr-1 pl-3">
            <input
              ref={inputRef}
              type="text"
              value={newFolderName}
              onChange={(event) => setNewFolderName(event.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="폴더 이름"
              disabled={disabled}
              className="w-24 bg-transparent text-xs text-foreground placeholder:text-muted focus:outline-none"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={handleConfirmNewFolder}
              className="rounded-full bg-tomato px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
            >
              확인
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={openNewFolderInput}
            className="shrink-0 rounded-full border border-line bg-placeholder px-3.5 py-1.5 text-xs font-medium text-foreground disabled:opacity-40"
          >
            + 새 폴더
          </button>
        )}
      </div>
    </div>
  );
}
