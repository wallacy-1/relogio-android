import { NativeModule, requireOptionalNativeModule } from 'expo';

export type RingInfo = {
  kind: 'alarm' | 'timer';
  id: string;
  label: string;
  time: string;
  sound: string;
  snoozeMin: number;
};

export type NativeAlarm = {
  id: string;
  h: number;
  m: number;
  label: string;
  days: number[]; // domingo..sábado, 0/1
  on: boolean;
  sound: string;
  vibrate: boolean;
  gradual: boolean;
};

export type Permissions = { notifications: boolean; exactAlarms: boolean; fullScreen: boolean };

export type UpdateStatus = { status: 'none' | 'running' | 'done' | 'failed'; done: number; total: number; version: string };

type Events = {
  onRingStart: (info: RingInfo) => void;
  onRingStop: (info: RingInfo) => void;
  onSnoozeChange: () => void;
  /** Etapa tocou, OK ou adiar na notificação. */
  onKitchenChange: () => void;
  /** Série feita, pular, OK ou +30 s na notificação. */
  onGymChange: () => void;
};

declare class ClockNativeModule extends NativeModule<Events> {
  setAlarms(json: string): void;
  getAlarms(): string;
  setSettings(json: string): void;
  scheduleTimer(id: string, endAt: number, label: string): void;
  cancelTimer(id: string): void;
  getTimers(): string;
  showTimerNotification(id: string, label: string, endAt: number, totalMs: number, remainingMs: number, paused: boolean): void;
  cancelTimerNotification(id: string): void;
  showStopwatchNotification(elapsedMs: number, running: boolean, laps: number): void;
  cancelStopwatchNotification(): void;
  setKitchen(json: string): void;
  getKitchen(): string;
  setGym(json: string): void;
  getGym(): string;
  /** JSON: id do alarme -> instante (ms) da soneca pendente. */
  getSnoozes(): string;
  cancelSnooze(id: string): void;
  getRinging(): RingInfo | null;
  stopRinging(): void;
  snoozeRinging(): void;
  addMinuteRinging(): void;
  setShowWhenLocked(enabled: boolean): void;
  getPermissions(): Permissions;
  requestNotifications(): void;
  openNotificationSettings(): void;
  openExactAlarmSettings(): void;
  openFullScreenSettings(): void;
  updateWidgets(): void;
  getAppVersion(): string;
  downloadUpdate(url: string, version: string): void;
  getUpdateStatus(): UpdateStatus;
  clearUpdate(): void;
  /** sha256 vazio pula a conferência do arquivo. */
  installUpdate(sha256: string): 'ok' | 'missing' | 'corrupt';
}

// Opcional: sem o módulo (ex.: Expo Go) o app ainda abre, só sem alarmes do sistema.
export default requireOptionalNativeModule<ClockNativeModule>('ClockNative');
