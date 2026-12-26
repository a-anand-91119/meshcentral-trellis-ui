import { go } from '../../store.ts';
import { PageHead, Tabs } from '../../ui/kit.tsx';
import { ScriptList } from './list.tsx';
import { Texts } from './texts.tsx';

const tabs = [
  { id: 'scripts', label: 'Scripts' },
  { id: 'texts', label: 'Texts' },
];
export function ScriptsPage({ tab }: { tab: string }) {
  const at = tab === 'texts' ? tab : 'scripts';
  return (
    <div className="page scripts-page">
      <PageHead
        page="scripts"
        title="Scripts"
        sub={
          at === 'texts'
            ? 'Short texts to type on a remote desktop'
            : 'Kept on this server and run on your devices. MeshCentral has no scheduler: a script runs when somebody starts it.'
        }
      />
      <Tabs label="Scripts" tabs={tabs} value={at} onChange={t => go(`scripts-${t}`)} />
      {at === 'texts' ? <Texts /> : <ScriptList />}
    </div>
  );
}
