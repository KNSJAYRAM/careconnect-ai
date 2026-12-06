import React, { useState, useEffect, useRef } from 'react';
import { Clock, Check } from 'lucide-react';
import {
  HOURS_12,
  MINUTES_60,
  PERIODS,
  parseTimeString,
  formatTimeParts,
  toMinutesSinceMidnight,
  minutesToTimeParts,
  getNowInTimeZone,
  getUserTimeZone
} from '../utils/timeUtils';

/**
 * Accessible, touch-friendly selectable TimePicker component.
 * - Opens on clicking either the input field or its clock icon.
 * - Lets users pick Hours (01-12), Minutes (00-59), and AM/PM without typing.
 * - Disables past time slots dynamically when `selectedDate === todayStr`.
 * - Emits formatted "HH:MM AM/PM" strings compatible with the existing backend API.
 */
const TimePicker = ({
  value,
  onChange,
  placeholder = 'Select time',
  id,
  selectedDate,
  todayStr: propTodayStr,
  currentMinutes: propCurrentMinutes
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [liveNow, setLiveNow] = useState(() => getNowInTimeZone(getUserTimeZone()));
  const containerRef = useRef(null);

  // Refresh internal clock every 15s while picker is open so passed slots disable automatically
  useEffect(() => {
    if (!isOpen) return;
    setLiveNow(getNowInTimeZone(getUserTimeZone()));
    const intervalId = setInterval(() => {
      setLiveNow(getNowInTimeZone(getUserTimeZone()));
    }, 15000);
    return () => clearInterval(intervalId);
  }, [isOpen]);

  const effectiveTodayStr = propTodayStr || liveNow.dateStr;
  const effectiveCurrentMinutes = typeof propCurrentMinutes === 'number' ? propCurrentMinutes : liveNow.minutes;
  const isToday = Boolean(selectedDate && effectiveTodayStr && selectedDate === effectiveTodayStr);
  const isPastDate = Boolean(selectedDate && effectiveTodayStr && selectedDate < effectiveTodayStr);

  const isSlotDisabled = (hour, minute, period) => {
    if (isPastDate) return true;
    if (!isToday) return false;
    const mins = toMinutesSinceMidnight({ hour, minute, period });
    return mins === null || mins <= effectiveCurrentMinutes;
  };

  const isPeriodDisabled = (period) => {
    if (isPastDate) return true;
    if (!isToday) return false;
    // Period is disabled only if all 12*60 slots in that period are <= effectiveCurrentMinutes
    const maxMinutesInPeriod = period === 'AM' ? 11 * 60 + 59 : 23 * 60 + 59;
    return maxMinutesInPeriod <= effectiveCurrentMinutes;
  };

  const isHourDisabled = (hour, period) => {
    if (isPastDate) return true;
    if (!isToday) return false;
    // Hour is disabled if even :59 in that hour/period is <= effectiveCurrentMinutes
    const maxMins = toMinutesSinceMidnight({ hour, minute: '59', period });
    return maxMins === null || maxMins <= effectiveCurrentMinutes;
  };

  const parsed = parseTimeString(value);
  const nextValidToday = effectiveCurrentMinutes < 1439 ? minutesToTimeParts(effectiveCurrentMinutes + 1) : null;
  const fallbackParts = isToday && nextValidToday ? nextValidToday : { hour: '09', minute: '00', period: 'AM' };

  const activeHour = parsed?.hour || fallbackParts.hour;
  const activeMinute = parsed?.minute || fallbackParts.minute;
  const activePeriod = parsed?.period || fallbackParts.period;

  // Close popover on outside click or Escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const findFirstValidMinuteFor = (hour, period) => {
    return MINUTES_60.find((m) => !isSlotDisabled(hour, m, period)) || null;
  };

  const findFirstValidHourFor = (period) => {
    return HOURS_12.find((h) => !isHourDisabled(h, period)) || null;
  };

  const handleSelect = (part, val) => {
    if (part === 'period') {
      if (isPeriodDisabled(val)) return;
      let nextHour = activeHour;
      let nextMinute = activeMinute;
      if (isHourDisabled(nextHour, val)) {
        nextHour = findFirstValidHourFor(val) || nextHour;
      }
      if (isSlotDisabled(nextHour, nextMinute, val)) {
        nextMinute = findFirstValidMinuteFor(nextHour, val) || nextMinute;
      }
      if (!isSlotDisabled(nextHour, nextMinute, val)) {
        onChange(formatTimeParts({ hour: nextHour, minute: nextMinute, period: val }));
      }
      return;
    }

    if (part === 'hour') {
      if (isHourDisabled(val, activePeriod)) return;
      let nextMinute = activeMinute;
      if (isSlotDisabled(val, nextMinute, activePeriod)) {
        nextMinute = findFirstValidMinuteFor(val, activePeriod) || nextMinute;
      }
      if (!isSlotDisabled(val, nextMinute, activePeriod)) {
        onChange(formatTimeParts({ hour: val, minute: nextMinute, period: activePeriod }));
      }
      return;
    }

    if (part === 'minute') {
      if (isSlotDisabled(activeHour, val, activePeriod)) return;
      onChange(formatTimeParts({ hour: activeHour, minute: val, period: activePeriod }));
    }
  };

  const handleToggle = () => {
    setIsOpen((prev) => !prev);
  };

  const columnBtnStyle = (selected, disabled) => ({
    width: '100%',
    padding: '0.45rem 0.25rem',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: selected ? 'var(--color-brand-600)' : 'transparent',
    color: disabled ? 'var(--text-subtle)' : selected ? '#ffffff' : 'var(--text-main)',
    opacity: disabled ? 0.42 : 1,
    fontWeight: selected ? 700 : 500,
    fontSize: '0.85rem',
    cursor: disabled ? 'not-allowed' : 'pointer',
    textAlign: 'center',
    transition: 'background-color 0.15s ease, color 0.15s ease'
  });

  const noSlotsToday = isToday && effectiveCurrentMinutes >= 1439;

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <input
          id={id}
          type="text"
          readOnly
          className="form-input"
          placeholder={placeholder}
          value={value || ''}
          onClick={handleToggle}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleToggle();
            }
          }}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          style={{
            paddingRight: '2.5rem',
            cursor: 'pointer',
            backgroundColor: 'var(--bg-surface)'
          }}
        />
        <button
          type="button"
          onClick={handleToggle}
          aria-label="Open time picker"
          style={{
            position: 'absolute',
            right: '0.5rem',
            background: 'none',
            border: 'none',
            padding: '0.3rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: isOpen ? 'var(--color-brand-600)' : 'var(--text-subtle)',
            cursor: 'pointer',
            borderRadius: 'var(--radius-sm)'
          }}
        >
          <Clock size={17} />
        </button>
      </div>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Choose appointment time"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            minWidth: '240px',
            width: '100%',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-xl)',
            zIndex: 60,
            padding: '0.75rem',
            animation: 'fadeInScale 0.15s ease-out'
          }}
        >
          {noSlotsToday ? (
            <div style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              No remaining time slots today. Please select a future date.
            </div>
          ) : (
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 0.85fr',
              gap: '0.4rem',
              marginBottom: '0.65rem'
            }}>
              {/* Hours Column */}
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-subtle)', textAlign: 'center', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                  Hr
                </div>
                <div style={{ maxHeight: '165px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.15rem', paddingRight: '2px' }}>
                  {HOURS_12.map((h) => {
                    const disabled = isHourDisabled(h, activePeriod);
                    return (
                      <button
                        key={h}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelect('hour', h)}
                        style={columnBtnStyle(parsed ? activeHour === h : false, disabled)}
                      >
                        {h}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Minutes Column */}
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-subtle)', textAlign: 'center', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                  Min
                </div>
                <div style={{ maxHeight: '165px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.15rem', paddingRight: '2px' }}>
                  {MINUTES_60.map((m) => {
                    const disabled = isSlotDisabled(activeHour, m, activePeriod);
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelect('minute', m)}
                        style={columnBtnStyle(parsed ? activeMinute === m : false, disabled)}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* AM / PM Column */}
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-subtle)', textAlign: 'center', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                  Period
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  {PERIODS.map((p) => {
                    const disabled = isPeriodDisabled(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelect('period', p)}
                        style={{
                          ...columnBtnStyle(parsed ? activePeriod === p : false, disabled),
                          border: '1px solid var(--border-color)',
                          padding: '0.55rem 0.25rem'
                        }}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid var(--border-light)',
            paddingTop: '0.55rem',
            gap: '0.5rem'
          }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              {value || 'Select time'}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={noSlotsToday}
              onClick={() => {
                if (!value && !noSlotsToday) {
                  onChange(formatTimeParts({ hour: activeHour, minute: activeMinute, period: activePeriod }));
                }
                setIsOpen(false);
              }}
              style={{ padding: '0.35rem 0.7rem', fontSize: '0.78rem' }}
            >
              <Check size={13} /> Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TimePicker;
