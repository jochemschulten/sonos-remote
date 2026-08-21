import { describe, expect, test } from 'vitest';
import {
  compileSchedule,
  currentBlock,
  humanDuration,
  isScheduleTitle,
  planSync,
  scheduleTitle,
  type CompiledAlarm,
  type ScheduleBlock
} from './schedule';

function block(start: string, stationName: string | null, volume = 18): ScheduleBlock {
  return {
    id: `${start}-${stationName ?? 'stil'}`,
    start,
    stationUrl: stationName === null ? null : `http://stream.test/${stationName}`,
    stationName: stationName ?? '',
    volume
  };
}

describe('compileSchedule', () => {
  test('duur van een blok loopt tot het volgende blok', () => {
    const { alarms } = compileSchedule([block('07:05', 'AccentFM'), block('07:55', 'GreatestHits')]);

    expect(alarms[0].start).toBe('07:05:00');
    expect(alarms[0].duration).toBe('00:50:00');
  });

  test('het laatste blok loopt door over middernacht naar het eerste', () => {
    const { alarms } = compileSchedule([block('22:00', 'Nachtradio'), block('07:05', 'AccentFM')]);

    const nacht = alarms.find((a) => a.start === '22:00:00');
    expect(nacht?.duration).toBe('09:05:00');
  });

  test('een stil blok levert geen alarm op maar begrenst het blok ervoor', () => {
    const { alarms } = compileSchedule([block('08:05', 'AccentFM'), block('18:00', null)]);

    expect(alarms).toHaveLength(1);
    expect(alarms[0].duration).toBe('09:55:00');
  });

  test('blokken worden op tijd gesorteerd, ongeacht invoervolgorde', () => {
    const { alarms } = compileSchedule([block('18:00', 'Avond'), block('07:05', 'Ochtend')]);

    expect(alarms.map((a) => a.start)).toEqual(['07:05:00', '18:00:00']);
  });

  test('een enkel blok vult de dag, geklemd op 23:59:00 want Sonos kent geen 24:00:00', () => {
    const { alarms } = compileSchedule([block('07:05', 'AccentFM')]);

    expect(alarms[0].duration).toBe('23:59:00');
  });

  test('twee blokken op dezelfde starttijd geven een fout', () => {
    const { errors } = compileSchedule([block('07:05', 'AccentFM'), block('07:05', 'GreatestHits')]);

    expect(errors).toContain('Twee blokken beginnen om 07:05.');
  });

  test('een schema zonder blokken geeft een fout en geen alarms', () => {
    const { alarms, errors } = compileSchedule([]);

    expect(alarms).toEqual([]);
    expect(errors).toContain('Het schema is leeg.');
  });

  test('een schema met alleen stilte geeft een fout', () => {
    const { alarms, errors } = compileSchedule([block('18:00', null), block('07:05', null)]);

    expect(alarms).toEqual([]);
    expect(errors).toContain('Er staat geen zender in het schema.');
  });

  test('volume en zender komen mee in het gecompileerde alarm', () => {
    const { alarms } = compileSchedule([block('07:05', 'AccentFM', 14), block('07:55', null)]);

    expect(alarms[0]).toMatchObject({
      stationUrl: 'http://stream.test/AccentFM',
      stationName: 'AccentFM',
      volume: 14
    });
  });
});

describe('currentBlock', () => {
  const dag = [block('07:05', 'AccentFM'), block('07:55', 'GreatestHits'), block('18:00', null)];

  test('vindt het blok waar de tijd in valt', () => {
    expect(currentBlock(dag, '08:30')?.start).toBe('07:55');
  });

  test('valt in het laatste blok als de tijd na middernacht maar voor het eerste blok ligt', () => {
    expect(currentBlock(dag, '03:00')?.start).toBe('18:00');
  });

  test('geeft null bij een leeg schema', () => {
    expect(currentBlock([], '08:30')).toBeNull();
  });
});

describe('humanDuration', () => {
  test('toont minuten onder het uur', () => {
    expect(humanDuration('00:50:00')).toBe('50 min');
  });

  test('toont uren en minuten', () => {
    expect(humanDuration('09:55:00')).toBe('9 uur 55 min');
  });

  test('laat losse minuten weg bij een heel uur', () => {
    expect(humanDuration('02:00:00')).toBe('2 uur');
  });
});

describe('planSync', () => {
  const alarm = (blockId: string): CompiledAlarm => ({
    blockId,
    start: '07:05:00',
    duration: '00:50:00',
    stationUrl: 'http://stream.test/AccentFM',
    stationName: 'AccentFM',
    volume: 18
  });

  test('een blok zonder gekoppelde wekker wordt aangemaakt', () => {
    const plan = planSync([alarm('b1')], {}, []);

    expect(plan.create.map((a) => a.blockId)).toEqual(['b1']);
    expect(plan.update).toEqual([]);
    expect(plan.remove).toEqual([]);
  });

  test('een blok met een wekker die nog op de speaker staat wordt bijgewerkt', () => {
    const plan = planSync([alarm('b1')], { b1: '42' }, ['42']);

    expect(plan.create).toEqual([]);
    expect(plan.update.map((u) => u.alarmId)).toEqual(['42']);
  });

  test('een wekker waarvan het blok is verdwenen wordt verwijderd', () => {
    const plan = planSync([], { b1: '42' }, ['42']);

    expect(plan.remove).toEqual(['42']);
  });

  test('een gekoppelde wekker die op de speaker is weggehaald wordt opnieuw aangemaakt', () => {
    const plan = planSync([alarm('b1')], { b1: '42' }, []);

    expect(plan.create.map((a) => a.blockId)).toEqual(['b1']);
    expect(plan.update).toEqual([]);
    expect(plan.remove).toEqual([]);
  });

  test('een verdwenen blok waarvan de wekker al weg is levert geen verwijdering op', () => {
    const plan = planSync([], { b1: '42' }, []);

    expect(plan.remove).toEqual([]);
  });
});

describe('scheduleTitle', () => {
  test('zet een prefix voor de zendernaam zodat de wekker herkenbaar is in de Sonos-app', () => {
    expect(scheduleTitle('AccentFM')).toBe('Schema · AccentFM');
  });

  test('herkent een eigen schema-wekker aan de titel', () => {
    expect(isScheduleTitle('Schema · AccentFM')).toBe(true);
    expect(isScheduleTitle('AccentFM')).toBe(false);
  });
});
