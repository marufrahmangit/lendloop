"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  type Category,
  type Condition,
} from "@/lib/categories";
import { errorMessage } from "@/lib/errors";
import { EmptyState, ListSkeleton } from "@/components/ui";

type Tool = Doc<"tools">;
type FormValues = { name: string; category: Category; condition: Condition; description: string };

const EMPTY: FormValues = { name: "", category: "power_tools", condition: "good", description: "" };

const inputClass =
  "w-full rounded-md border border-neutral-300 dark:border-neutral-600 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none";

export function ListingsManager() {
  const tools = useQuery(api.tools.listMine);
  const [editing, setEditing] = useState<Tool | null>(null);

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section>
        <h2 className="mb-3 font-medium">{editing ? `Edit \u201C${editing.name}\u201D` : "List a tool"}</h2>
        <ToolForm
          key={editing?._id ?? "new"}
          tool={editing}
          onDone={() => setEditing(null)}
        />
      </section>
      <section>
        <h2 className="mb-3 font-medium">Your tools</h2>
        <ToolList tools={tools} editingId={editing?._id} onEdit={setEditing} />
      </section>
    </div>
  );
}

function ToolForm({ tool, onDone }: { tool: Tool | null; onDone: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const [values, setValues] = useState<FormValues>(
    tool
      ? {
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
        }
      : EMPTY,
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (tool) {
        await update({ toolId: tool._id, ...values });
        onDone();
      } else {
        await create(values);
        setValues(EMPTY);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border border-neutral-200 dark:border-neutral-800 p-4">
      <label className="block text-sm">
        <span className="mb-1 block text-neutral-600 dark:text-neutral-300">Name</span>
        <input
          className={inputClass}
          value={values.name}
          onChange={(e) => set("name", e.target.value)}
          minLength={2}
          maxLength={60}
          required
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="mb-1 block text-neutral-600 dark:text-neutral-300">Category</span>
          <select
            className={inputClass}
            value={values.category}
            onChange={(e) => set("category", e.target.value as Category)}
          >
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-neutral-600 dark:text-neutral-300">Condition</span>
          <select
            className={inputClass}
            value={values.condition}
            onChange={(e) => set("condition", e.target.value as Condition)}
          >
            {Object.entries(CONDITION_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 flex justify-between text-neutral-600 dark:text-neutral-300">
          <span>Short description</span>
          <span className="text-xs text-neutral-400 dark:text-neutral-500">{values.description.length}/300</span>
        </span>
        <textarea
          className={`${inputClass} h-24 resize-none`}
          value={values.description}
          onChange={(e) => set("description", e.target.value)}
          maxLength={300}
        />
      </label>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 dark:bg-red-950 px-3 py-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 dark:hover:bg-neutral-300 disabled:opacity-50"
        >
          {saving ? "Saving\u2026" : tool ? "Save changes" : "List tool"}
        </button>
        {tool && (
          <button
            type="button"
            onClick={onDone}
            className="rounded-md border border-neutral-300 dark:border-neutral-600 px-3 py-1.5 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function ToolList({
  tools,
  editingId,
  onEdit,
}: {
  tools: Tool[] | undefined;
  editingId: Tool["_id"] | undefined;
  onEdit: (tool: Tool) => void;
}) {
  if (tools === undefined) return <ListSkeleton rows={2} />;
  if (tools.length === 0) {
    return (
      <EmptyState title="No listings yet">Use the form to list your first tool.</EmptyState>
    );
  }
  return (
    <ul className="space-y-3">
      {tools.map((tool) => (
        <ToolRow key={tool._id} tool={tool} active={tool._id === editingId} onEdit={onEdit} />
      ))}
    </ul>
  );
}

function ToolRow({
  tool,
  active,
  onEdit,
}: {
  tool: Tool;
  active: boolean;
  onEdit: (tool: Tool) => void;
}) {
  const remove = useMutation(api.tools.remove);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  async function onRemove() {
    if (!window.confirm(`Remove \u201C${tool.name}\u201D? Pending requests for it will be cancelled.`)) {
      return;
    }
    setError(null);
    setRemoving(true);
    try {
      await remove({ toolId: tool._id });
    } catch (err) {
      setError(errorMessage(err));
      setRemoving(false);
    }
  }

  return (
    <li
      className={`rounded-lg border p-4 ${active ? "border-neutral-900 dark:border-neutral-100" : "border-neutral-200 dark:border-neutral-800"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{tool.name}</p>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {CATEGORY_LABELS[tool.category]} &middot; {CONDITION_LABELS[tool.condition]}
          </p>
          {tool.description && (
            <p className="mt-2 text-sm break-words text-neutral-700 dark:text-neutral-300">{tool.description}</p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            onClick={() => onEdit(tool)}
            className="rounded-md border border-neutral-300 dark:border-neutral-600 px-2.5 py-1 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-800"
          >
            Edit
          </button>
          <button
            onClick={onRemove}
            disabled={removing}
            className="rounded-md border border-red-200 dark:border-red-900 px-2.5 py-1 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50"
          >
            {removing ? "Removing\u2026" : "Delete"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </li>
  );
}
