// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { track, clearTelemetry, buildTelemetryReport, readTelemetry } from './telemetry';
import { downloadTextFile } from './download';

describe('telemetry 本地诊断数据', () => {
  beforeEach(() => {
    clearTelemetry();
    localStorage.clear();
  });

  it('buildTelemetryReport 汇总事件计数并保留事件明细', () => {
    track('run_start', 0, { region: 'SEA' });
    track('run_start', 0, { region: 'UK' });
    track('first_payment', 9, { amount: 180 });

    const report = JSON.parse(buildTelemetryReport());
    expect(report.eventCount).toBe(3);
    expect(report.counts.run_start).toBe(2);
    expect(report.counts.first_payment).toBe(1);
    expect(report.events).toHaveLength(3);
    expect(report.exportedAt).toBeTruthy();
    expect(readTelemetry()).toHaveLength(3);
  });

  it('downloadTextFile 在不支持 createObjectURL 的环境下安全返回 false', () => {
    const original = URL.createObjectURL;
    (URL as unknown as { createObjectURL?: typeof URL.createObjectURL }).createObjectURL = undefined;
    try {
      expect(downloadTextFile('x.json', '{}')).toBe(false);
    } finally {
      URL.createObjectURL = original;
    }
  });
});
