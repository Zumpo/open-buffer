import { SchedulerWorkbench } from '@/components/scheduler-workbench';
import {
  getDefaultProfileId,
  isPasscodeProtected,
  isZumpoConfigured,
} from '@/lib/zumpo';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  return (
    <SchedulerWorkbench
      configured={isZumpoConfigured()}
      passcodeProtected={isPasscodeProtected()}
      defaultProfileId={getDefaultProfileId() ?? null}
    />
  );
}
