import { LogOut } from 'lucide-react';
import { signOut } from '../../live/backend.ts';
import { Button } from '../../ui/kit.tsx';
import { Mark } from '../brand/logo.tsx';
import { account } from './index.ts';
import { openDialog } from '../../store.ts';
import { EmailDialog, VerifyDialog } from './dialogs.tsx';
import { Row, Steps } from './security.tsx';

/** Shown instead of the app while the server requires a second step and the account has none. */
export function Gate() {
  const me = account.use();
  return (
    <main className="login">
      <section className="account-gate">
        <Mark size={34} />
        <h1>Add a second step</h1>
        <p>This server asks everyone for a second step besides the password. Add at least one to go on.</p>
        {me.locked ? (
          <p className="failed">{me.locked} Ask an administrator for help.</p>
        ) : me.steps.frozen ? (
          <p className="failed">
            An administrator has locked second steps, so you cannot add one here. Ask an administrator for help.
          </p>
        ) : (
          <>
            <Steps me={me} only />
            {me.offered.includes('email') && !me.verified && !me.elsewhere && (
              <Row title="Email address" text={me.email || 'None yet'}>
                {me.checksEmail && me.email && <Button onClick={() => openDialog(<VerifyDialog />)}>Confirm</Button>}
                {!me.emailIsName && <Button onClick={() => openDialog(<EmailDialog />)}>Change</Button>}
              </Row>
            )}
          </>
        )}
        {me.canSignOut && (
          <>
            <hr className="rule" />
            <Button icon={LogOut} onClick={() => void signOut()}>
              Sign out
            </Button>
          </>
        )}
      </section>
    </main>
  );
}
