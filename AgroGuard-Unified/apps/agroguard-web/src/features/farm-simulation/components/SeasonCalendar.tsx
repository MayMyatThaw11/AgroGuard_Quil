import React, { useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import type { DateClickArg } from '@fullcalendar/interaction';
import type { EventClickArg, EventInput } from '@fullcalendar/core';
import { DateTime } from 'luxon';
import { SEASON_DAYS } from '../lib/metrics';
import { useLang } from '../lib/i18n';

interface SeasonCalendarProps {
  readonly currentDay: number;
  readonly onSelectDay: (day: number) => void;
  readonly presetCountry: string;
}

/**
 * Illustrative season-start anchor. This is a fixed preview convenience, not
 * a verified planting date: Day 1 of the replay has no recorded calendar
 * date, so the grid states its anchor openly instead of implying one.
 */
const ILLUSTRATIVE_SEASON_START = DateTime.fromISO('2026-06-01');

interface TaskTemplate {
  readonly title: string;
  readonly startDay: number;
  readonly endDayExclusive: number;
  readonly detail: string;
}

const TASK_TEMPLATES: TaskTemplate[] = [
  { title: 'Example: transplanting window', startDay: 1, endDayExclusive: 11, detail: 'Illustrative planting window. No nursery record or labour plan exists.' },
  { title: 'Example: AWD valve check', startDay: 30, endDayExclusive: 31, detail: 'Illustrative inspection reminder. No device is registered and no telemetry is read.' },
  { title: 'Example: sensor maintenance', startDay: 45, endDayExclusive: 46, detail: 'Illustrative upkeep slot. No sensor inventory or service log exists.' },
  { title: 'Example: panicle scouting', startDay: 70, endDayExclusive: 73, detail: 'Illustrative scouting window. No field observation is recorded.' },
  { title: 'Example: drainage and harvest planning', startDay: 110, endDayExclusive: 121, detail: 'Illustrative planning window. No harvest record, buyer or price is implied.' }
];

const STAGE_BANDS = [
  { startDay: 1, endDayExclusive: 25 },
  { startDay: 25, endDayExclusive: 55 },
  { startDay: 55, endDayExclusive: 85 },
  { startDay: 85, endDayExclusive: 110 },
  { startDay: 110, endDayExclusive: 121 }
];

function dayToDate(day: number): string {
  return ILLUSTRATIVE_SEASON_START.plus({ days: day - 1 }).toISODate() ?? '';
}

/**
 * Season task calendar (local preview only).
 *
 * A month grid over the illustrative 120-day season. Stage bands and example
 * tasks are static templates: nothing is persisted, nothing is scheduled
 * against a real farm, and dragging is disabled because there is no backend
 * to accept a move. Selecting a day mirrors the replay scrubber through the
 * shared day state; the calendar never advances simulation time itself.
 */
export const SeasonCalendar: React.FC<SeasonCalendarProps> = ({
  currentDay,
  onSelectDay,
  presetCountry
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const my = useLang() === 'my';
  const calendar = useRef<FullCalendar>(null);
  const date = dayToDate(currentDay);
  const month = date.slice(0, 7);
  useEffect(() => {
    calendar.current?.getApi().gotoDate(month + '-01');
  }, [month]);
  const tasksForLocale = useMemo(() => {
    if (!my) return TASK_TEMPLATES;
    const copy = [
      ['ပျိုးပြောင်းချိန်', 'ပျိုးခင်းနှင့် လုပ်သားမှတ်တမ်း မရှိပါ။'],
      ['ရေသွင်းအဆို့ရှင် စစ်ဆေးရန်', 'စက်နှင့် ချိတ်ဆက်ထားခြင်း မရှိပါ။'],
      ['အာရုံခံကိရိယာ စစ်ဆေးရန်', 'ပြုပြင်ထိန်းသိမ်းမှု မှတ်တမ်းမရှိပါ။'],
      ['နှံထွက်ချိန် ကွင်းဆင်းကြည့်ရန်', 'ကွင်းဆင်းမှတ်တမ်း မရှိပါ။'],
      ['ရေထုတ်ရန်နှင့် ရိတ်သိမ်းရန်', 'ရိတ်သိမ်းမှု၊ ဝယ်သူနှင့် ဈေးနှုန်း မှတ်တမ်းမရှိပါ။'],
    ];
    return TASK_TEMPLATES.map((task, i) => ({ ...task, title: copy[i][0], detail: copy[i][1] }));
  }, [my]);

  const events: EventInput[] = useMemo(() => {
    const bands: EventInput[] = STAGE_BANDS.map((band, index) => ({
      id: `stage-${index}`,
      start: dayToDate(band.startDay),
      end: dayToDate(band.endDayExclusive),
      display: 'background',
      extendedProps: { kind: 'stage' }
    }));
    const tasks: EventInput[] = tasksForLocale.map((task, index) => ({
      id: `task-${index}`,
      title: task.title,
      start: dayToDate(task.startDay),
      end: dayToDate(task.endDayExclusive),
      allDay: true,
      extendedProps: { kind: 'example-task', detail: task.detail }
    }));
    return [...bands, ...tasks];
  }, [tasksForLocale]);

  const selected = useMemo(
    () => tasksForLocale.find((_, index) => `task-${index}` === selectedId) ?? null,
    [selectedId, tasksForLocale]
  );

  const handleDateClick = (arg: DateClickArg) => {
    const clicked = DateTime.fromISO(arg.dateStr);
    const offset = Math.round(clicked.diff(ILLUSTRATIVE_SEASON_START, 'days').days) + 1;
    if (offset >= 1 && offset <= SEASON_DAYS) onSelectDay(offset);
  };

  const handleEventClick = (arg: EventClickArg) => {
    if (arg.event.display === 'background') return;
    setSelectedId(arg.event.id);
  };

  const anchorLabel = ILLUSTRATIVE_SEASON_START.setLocale(my ? 'my' : 'en').toFormat('dd LLL yyyy');
  const selectedRange = selected
    ? `${DateTime.fromISO(dayToDate(selected.startDay)).toFormat('dd LLL')} – ${DateTime.fromISO(dayToDate(selected.endDayExclusive - 1)).toFormat('dd LLL yyyy')}`
    : null;

  return (
    <section className="season-calendar" aria-label={my ? 'ရာသီပြက္ခဒိန်' : 'Season task calendar'}>
      <div className="season-calendar-head">
        <div>
          <h3>{my ? 'စပါးရာသီ နမူနာပြက္ခဒိန်' : 'Example rice season'}</h3>
          <p>{my
            ? anchorLabel + ' မှ ရက် ၁၂၀ သရုပ်ပြပါသည်။ စက်၏အချိန်ကို အသုံးပြုသည်။ အမှန်တကယ် စိုက်ရက် မသိရပါ။ လုပ်ငန်းများကို သိမ်းမထားပါ။'
            : '120 days from ' + anchorLabel + ' in browser time. The planting date is unverified. These tasks are unsaved examples.'}
            {' · '}{presetCountry}
          </p>
        </div>
        <span className="season-calendar-day">
          {my ? 'သရုပ်ပြရက်' : 'Replay day'} {currentDay}/{SEASON_DAYS} · {date}
        </span>
      </div>

      <ul className="season-calendar-tasks" aria-label={my ? 'နမူနာလုပ်ငန်းများ' : 'Example tasks'}>
        {tasksForLocale.map((task, index) => {
          const id = `task-${index}`;
          const range = `${DateTime.fromISO(dayToDate(task.startDay)).toFormat('dd LLL')}–${DateTime.fromISO(dayToDate(task.endDayExclusive - 1)).toFormat('dd LLL')}`;
          return (
            <li key={id}>
              <button
                type="button"
                className="btn"
                aria-pressed={selectedId === id}
                onClick={() => setSelectedId(id)}
                title={`${task.title}, ${range}`}
              >
                {task.title} · {range}
              </button>
            </li>
          );
        })}
      </ul>

      <FullCalendar
        ref={calendar}
        locale={my ? 'my' : 'en'}
        buttonHints={my ? { prev: 'ယခင်လ', next: 'နောက်လ' } : { prev: 'Previous month', next: 'Next month' }}
        plugins={[dayGridPlugin, interactionPlugin]}
        initialView="dayGridMonth"
        initialDate={dayToDate(currentDay)}
        validRange={{ start: dayToDate(1), end: dayToDate(SEASON_DAYS + 1) }}
        events={events}
        dateClick={handleDateClick}
        eventClick={handleEventClick}
        dayCellClassNames={arg => {
          const cellDay = DateTime.fromJSDate(arg.date).startOf('day');
          const offset = Math.round(cellDay.diff(ILLUSTRATIVE_SEASON_START.startOf('day'), 'days').days) + 1;
          return offset === currentDay ? ['season-calendar-selected-day'] : [];
        }}
        headerToolbar={{ left: 'prev,next', center: 'title', right: '' }}
        height={540}
        timeZone="local"
        editable={false}
        selectable={false}
        dayMaxEvents={3}
      />

      <div className="season-calendar-detail" aria-live="polite">
        {selected && selectedRange ? (
          <>
            <strong>{selected.title}</strong>
            <span>{selectedRange} · {my ? 'နမူနာသာဖြစ်သည်။ မသိမ်းရသေးပါ။' : 'Local example · Unscheduled and unsaved'}</span>
            <span>{selected.detail}</span>
          </>
        ) : (
          <span>{my ? 'အချိန်နှင့် အရင်းအမြစ်ကိုကြည့်ရန် လုပ်ငန်းရွေးပါ။ ရက်ရွေးပါက သရုပ်ပြရက် ပြောင်းမည်။' : 'Select a task to inspect its timing and source. Select a date to change the replay day.'}</span>
        )}
      </div>
    </section>
  );
};
