import { useMemo, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import type { Task } from "@job-tracker/shared";
import styles from "./TaskCombobox.module.css";

/** Due-dated tasks first (soonest), then recently logged ones, then the rest by title. */
export function sortTasksForPicker(tasks: Task[], recentTaskIds: Set<number>): Task[] {
  const rank = (t: Task) => (t.dueDate ? 0 : recentTaskIds.has(t.id) ? 1 : 2);
  return [...tasks].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.dueDate ?? "").localeCompare(b.dueDate ?? "") ||
      a.title.localeCompare(b.title)
  );
}

interface Item {
  key: string;
  label: string;
  task?: Task;
  create?: string;
}

interface Props {
  tasks: Task[];
  value: Task | null;
  onChange: (task: Task | null) => void;
  onCreate: (title: string) => Promise<Task>;
}

/** Search the project's tasks, or create one inline when nothing matches. */
export function TaskCombobox({ tasks, value, onChange, onCreate }: Props) {
  const [query, setQuery] = useState(value?.title ?? "");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const taskItems = useMemo<Item[]>(
    () => tasks.map((t) => ({ key: `task:${t.id}`, label: t.title, task: t })),
    [tasks]
  );
  const selected = value ? taskItems.find((i) => i.task?.id === value.id) ?? { key: `task:${value.id}`, label: value.title, task: value } : null;

  const trimmed = query.trim();
  const exact = taskItems.some((i) => i.label.toLocaleLowerCase() === trimmed.toLocaleLowerCase());
  const items: Item[] =
    trimmed && !exact && trimmed !== selected?.label
      ? [...taskItems, { key: "create", label: `+ Create task "${trimmed}"`, create: trimmed }]
      : taskItems;

  const handleValueChange = async (item: Item | null) => {
    if (item?.create) {
      const title = item.create;
      setCreating(true);
      setCreateError(null);
      try {
        const task = await onCreate(title);
        onChange(task);
        setQuery(task.title);
      } catch (err) {
        // Base UI resets the input when the popup closes; put the typed title back.
        setCreateError(err instanceof Error ? err.message : "Could not create the task");
        setQuery(title);
      } finally {
        setCreating(false);
      }
      return;
    }
    setCreateError(null);
    onChange(item?.task ?? null);
  };

  return (
    <>
    <Combobox.Root
      items={items}
      value={selected}
      onValueChange={handleValueChange}
      inputValue={query}
      onInputValueChange={setQuery}
      itemToStringLabel={(item: Item) => item.label}
      isItemEqualToValue={(a: Item, b: Item) => a.key === b.key}
    >
      <Combobox.Input
        className={styles.input}
        aria-label="Task"
        placeholder="Task: search or + create…"
        disabled={creating}
      />
      <Combobox.Portal>
        <Combobox.Positioner className={styles.positioner} sideOffset={4}>
          <Combobox.Popup className={styles.popup}>
            <Combobox.Empty>
              <div className={styles.empty}>No open tasks. Type to create one.</div>
            </Combobox.Empty>
            <Combobox.List>
              {(item: Item) => (
                <Combobox.Item
                  key={item.key}
                  value={item}
                  className={`${styles.item}${item.create ? ` ${styles.create}` : ""}`}
                >
                  {item.label}
                  {item.task?.dueDate && <span className={styles.due}>due {item.task.dueDate}</span>}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
    {createError && (
      <p className={styles.error} role="alert">
        {createError}
      </p>
    )}
    </>
  );
}
