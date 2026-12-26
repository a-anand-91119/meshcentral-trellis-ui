import { go } from '../../store.ts';
import { PageHead, Tabs } from '../../ui/kit.tsx';
import { Attention } from './attention.tsx';
import { FindProgram } from './programs.tsx';

const tabs = [
  { id: 'attention', label: 'Needs attention' },
  { id: 'programs', label: 'Find a program' },
];
export function HealthPage({ tab }: { tab: string }) {
  const at = tab === 'programs' ? tab : 'attention';
  return (
    <div className="page health-page">
      <PageHead
        page="health"
        title="Health"
        sub={
          at === 'programs'
            ? 'Which devices have a program, and in which version'
            : 'What agents report when they connect and when something changes. Offline devices show what was last known.'
        }
      />
      <Tabs label="Health" tabs={tabs} value={at} onChange={t => go(`health-${t}`)} />
      {at === 'programs' ? <FindProgram /> : <Attention />}
    </div>
  );
}
