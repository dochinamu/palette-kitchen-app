"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { createUserFolder } from "@/lib/folders";
import type { Folder } from "@/types/recipe";

interface FolderPickerProps {
  folders: Folder[];
  value: string | null;
  onChange: (folderId: string | null) => void;
  onFolderCreated?: (folder: Folder) => void;
  disabled?: boolean;
}

export function FolderPicker({
  folders,
  value,
  onChange,
  onFolderCreated,
  disabled = false,
}: FolderPickerProps) {
  const { user } = useAuth();
  const [createdFolders, setCreatedFolders] = useState<Folder[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const visibleFolders = useMemo(() => {
    const seen = new Set<string>();
    const list: Folder[] = [];

    for (const folder of createdFolders) {
      if (folder.id && !seen.has(folder.id)) {
        seen.add(folder.id);
        list.push(folder);
      }
    }

    for (const folder of folders) {
      if (folder.id && !seen.has(folder.id)) {
        seen.add(folder.id);
        list.push(folder);
      }
    }

    return list;
  }, [folders, createdFolders]);

  function openNewFolderInput() {
    if (disabled || isCreating) {
      return;
    }
    setIsAdding(true);
    setNewFolderName("");
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  }

  async function handleConfirmNewFolder() {
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setIsAdding(false);
      setNewFolderName("");
      return;
    }

    if (isCreating) {
      return;
    }

    const existing = visibleFolders.find(
      (folder) => folder.name.trim() === trimmed,
    );
    if (existing) {
      onChange(existing.id);
      setIsAdding(false);
      setNewFolderName("");
      return;
    }

    setIsCreating(true);
    try {
      const created = await createUserFolder({
        userId: user?.id,
        name: trimmed,
      });
      setCreatedFolders((prev) => [created, ...prev]);
      onFolderCreated?.(created);
      onChange(created.id);
      setIsAdding(false);
      setNewFolderName("");
    } catch (error) {
      console.error("Failed to create folder:", error);
    } finally {
      setIsCreating(false);
    }
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void handleConfirmNewFolder();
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
          disabled={disabled || isCreating}
          onClick={() => onChange(null)}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors disabled:opacity-40 ${
            value === null
              ? "border-tomato bg-tomato font-semibold text-white"
              : "border-line bg-background font-medium text-foreground"
          }`}
        >
          폴더 없음
        </button>

        {visibleFolders.map((folder) => {
          const isSelected = value === folder.id;
          return (
            <button
              key={folder.id}
              type="button"
              disabled={disabled || isCreating}
              onClick={() => onChange(folder.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors disabled:opacity-40 ${
                isSelected
                  ? "border-tomato bg-tomato font-semibold text-white"
                  : "border-line bg-background font-medium text-foreground"
              }`}
            >
              {folder.name}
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
              disabled={disabled || isCreating}
              className="w-24 bg-transparent text-xs text-foreground placeholder:text-muted focus:outline-none"
            />
            <button
              type="button"
              disabled={disabled || isCreating}
              onClick={() => void handleConfirmNewFolder()}
              className="rounded-full bg-tomato px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
            >
              저장
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled || isCreating}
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
