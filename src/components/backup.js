import { todayStr } from '../store';

export function downloadBackup(data, setData) {
  const blob = new Blob([JSON.stringify({ ...data, draft: null }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `gymlog-backup-${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  setData((d) => ({ ...d, settings: { ...d.settings, lastBackupAt: Date.now() } }));
}

export function backupOverdue(data) {
  const hasData = data.workouts.length + data.meals.length + data.bodyWeights.length >= 5;
  const last = data.settings.lastBackupAt;
  return hasData && (!last || Date.now() - last > 7 * 86400000);
}
