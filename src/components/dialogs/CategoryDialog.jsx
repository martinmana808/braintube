import { useState } from 'react';
import { FolderPlus } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '../../data/AppProvider';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

export function CategoryDialog({ open, onOpenChange }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="New category" description="Group channels by topic, then focus on one group at a time." icon={<FolderPlus />} width={420}>
      <CategoryForm onDone={() => onOpenChange(false)} />
    </Modal>
  );
}

function CategoryForm({ onDone }) {
  const { addCategory } = useApp();
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const category = await addCategory(name);
      toast.success(`Category “${category.name}” created`);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Engineering, Music, Stoicism"
          className="h-10 w-full rounded-[10px] bg-white px-3 text-sm shadow-card outline-none ring-1 ring-inset ring-line-strong placeholder:text-zinc-400 focus:ring-2 focus:ring-brand-500"
        />
        {error && <p className="mt-2 text-[13px] text-red-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button size="sm" onClick={onDone}>
            Cancel
          </Button>
          <Button size="sm" type="submit" variant="primary" loading={busy} disabled={!name.trim()}>
            Create category
          </Button>
        </div>
    </form>
  );
}
