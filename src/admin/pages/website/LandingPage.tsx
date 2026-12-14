import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { getSectionDraft, publishPage, saveSectionDraft, type CmsSectionRow } from "../../services/cmsService";
import { useActivityLog } from "../../hooks/useActivityLog";
import { useAdminToast } from "../../components/AdminToastProvider";
import { useUnsavedChangesGuard } from "../../hooks/useUnsavedChangesGuard";
import { AdminProductPicker } from "../../components/AdminProductPicker";
import { listAllPosts } from "../../../services/blog/blogService";
import { BLOG_CATEGORY_PRESETS, isLive, type BlogPost } from "../../../lib/blog";
import { LANDING_GROUPS, mergeLandingContent, type LandingContent, type LandingField } from "../../../data/landingContent";

const MIGRATION_FILE = "supabase/migrations/20261210100000_landing_page_cms.sql";
const inputClass = "w-full rounded-xl border border-line bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none";

type Row = Record<string, string>;

function ListEditor({ field, rows, onChange }: { field: LandingField; rows: Row[]; onChange: (rows: Row[]) => void }) {
  const move = (i: number, by: -1 | 1) => {
    const next = [...rows];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {rows.map((row, i) => (
        <div key={i} className="rounded-xl border border-line p-3 space-y-2">
          <div className="flex justify-between text-sm">
            <strong>{i + 1}</strong>
            <span className="flex gap-3">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" className="disabled:opacity-30">↑</button>
              <button type="button" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Move down" className="disabled:opacity-30">↓</button>
              <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="text-red-600">Remove</button>
            </span>
          </div>
          {(field.item ?? []).map((f) => {
            const set = (value: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [f.key]: value } : r)));
            return (
              <label key={f.key} className="block text-xs text-steel-500">
                {f.label}
                {f.kind === "textarea" ? (
                  <textarea rows={3} className={`${inputClass} mt-1`} value={row[f.key] ?? ""} onChange={(e) => set(e.target.value)} />
                ) : (
                  <input className={`${inputClass} mt-1`} value={row[f.key] ?? ""} onChange={(e) => set(e.target.value)} />
                )}
              </label>
            );
          })}
        </div>
      ))}
      <button type="button" className="btn-outline text-sm" onClick={() => onChange([...rows, Object.fromEntries((field.item ?? []).map((f) => [f.key, ""]))])}>
        Add
      </button>
    </div>
  );
}

/** A list of the categories in use (and the usual ones), each with how many articles the public can read. */
function BlogCategoryField({ field, value, onChange }: { field: LandingField; value: string; onChange: (v: string) => void }) {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  useEffect(() => {
    listAllPosts().then(setPosts);
  }, []);
  // the saved value goes first, so it is the spelling the list keeps
  const names = new Map<string, string>();
  for (const name of [value, ...posts.map((p) => p.category), ...BLOG_CATEGORY_PRESETS]) {
    const key = name.trim().toLowerCase();
    if (key && !names.has(key)) names.set(key, name);
  }
  const published = (key: string) => posts.filter((p) => isLive(p) && p.category.trim().toLowerCase() === key).length;
  return (
    <label className="block text-sm font-medium">
      {field.label}
      <select className={`${inputClass} mt-1 font-normal`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All categories (newest articles)</option>
        {[...names].map(([key, name]) => (
          <option key={key} value={name}>
            {name} ({published(key)} published)
          </option>
        ))}
      </select>
      {field.help && <p className="mt-1 text-xs font-normal text-steel-500">{field.help}</p>}
    </label>
  );
}

function FieldEditor({ field, value, onChange }: { field: LandingField; value: unknown; onChange: (v: unknown) => void }) {
  const help = field.help ? <p className="mt-1 text-xs text-steel-500">{field.help}</p> : null;
  if (field.kind === "boolean") {
    return (
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> {field.label}
      </label>
    );
  }
  if (field.kind === "blogCategory") return <BlogCategoryField field={field} value={String(value ?? "")} onChange={onChange} />;
  if (field.kind === "products" || field.kind === "list") {
    return (
      <div>
        <p className="mb-1 text-sm font-medium">{field.label}</p>
        {field.kind === "products" ? (
          <AdminProductPicker selectedIds={value as number[]} onChange={onChange} maxItems={field.max} />
        ) : (
          <ListEditor field={field} rows={value as Row[]} onChange={onChange} />
        )}
        {help}
      </div>
    );
  }
  return (
    <label className="block text-sm font-medium">
      {field.label}
      {field.kind === "textarea" ? (
        <textarea rows={3} className={`${inputClass} mt-1 font-normal`} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={`${inputClass} mt-1 font-normal`} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      )}
      {help}
    </label>
  );
}

export default function LandingPageEditor() {
  const { user } = useAuth();
  const { logActivity } = useActivityLog();
  const { showToast } = useAdminToast();
  const [section, setSection] = useState<CmsSectionRow | null | undefined>(undefined);
  const [form, setForm] = useState<LandingContent>(() => mergeLandingContent({}));
  const [open, setOpen] = useState<string | null>("hero");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const guardDialog = useUnsavedChangesGuard(dirty);

  useEffect(() => {
    getSectionDraft("landing", "content").then((s) => {
      setSection(s);
      if (s) setForm(mergeLandingContent(s.content));
    });
  }, []);

  const set = (group: string, key: string, value: unknown) => {
    setForm((f) => ({ ...f, [group]: { ...f[group], [key]: value } }));
    setDirty(true);
  };

  const save = async () => {
    if (!section || !user) return;
    setBusy(true);
    const content = mergeLandingContent(form);
    const { error } = await saveSectionDraft(section.sectionId, { content }, user.id);
    setBusy(false);
    if (error) return showToast(error, "error");
    setForm(content);
    setDirty(false);
    showToast("Draft saved");
    logActivity("cms.draft_saved", "cms_section", section.sectionId, { sectionKey: "landing-content" });
  };

  const publish = async () => {
    if (dirty) return showToast("Save the draft before publishing", "error");
    setBusy(true);
    const { error } = await publishPage("landing");
    setBusy(false);
    if (error) return showToast("Publish failed", "error");
    showToast("Published");
    logActivity("cms.page_published", "cms_page", "landing", { via: "landing-editor" });
  };

  if (section === undefined) return <div className="p-10 text-[13.5px] text-steel-500">Loading…</div>;
  if (section === null) {
    return (
      <div className="p-6 lg:p-10 max-w-3xl text-sm">
        The landing page editor needs its database setup. Run <code>{MIGRATION_FILE}</code> in Supabase, then reload.
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h2 className="font-display uppercase text-[13.5px]">Landing page</h2>
        <div className="flex items-center gap-3">
          <a href="/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
            View site <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button type="button" onClick={save} disabled={busy || !dirty} className="btn-outline disabled:opacity-50">Save Draft</button>
          <button type="button" onClick={publish} disabled={busy || dirty} className="btn-dark disabled:opacity-50">Publish</button>
        </div>
      </div>

      <div className="space-y-3">
        {LANDING_GROUPS.map((group) => (
          <div key={group.key} className="card-surface">
            <button type="button" aria-expanded={open === group.key} onClick={() => setOpen(open === group.key ? null : group.key)} className="flex w-full justify-between px-4 py-3 text-left text-sm font-semibold">
              {group.title}
              <span>{open === group.key ? "−" : "+"}</span>
            </button>
            {open === group.key && (
              <div className="space-y-4 border-t border-line p-4">
                {group.fields.map((field) => (
                  <FieldEditor key={field.key} field={field} value={form[group.key][field.key]} onChange={(v) => set(group.key, field.key, v)} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {guardDialog}
    </div>
  );
}
