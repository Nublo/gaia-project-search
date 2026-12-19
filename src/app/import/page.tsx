import type { Metadata } from 'next';
import ImportReplay from '@/components/ImportReplay';

export const metadata: Metadata = {
  title: 'Import a BGA Replay',
};

export default function ImportPage() {
  return (
    <div className="min-h-screen bg-slate-950">
      <ImportReplay />
    </div>
  );
}
