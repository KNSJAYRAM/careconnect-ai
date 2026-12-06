import React, { useState, useEffect, useRef } from 'react';
import { Clock, Check } from 'lucide-react';
import { HOURS_12, MINUTES_60, PERIODS, parseTimeString, formatTimeParts } from '../utils/timeUtils';

/**
 * Accessible, touch-friendly selectable TimePicker component.
 * - Opens on clicking either the input field or its clock icon.
 * - Lets users pick Hours (01-12), Minutes (00-59), and AM/PM without typing.
 * - Emits formatted "HH:MM AM/PM" strings compatible with the existing backend API.
 */
const TimePicker = ({ value, onChange, placeholder = 'Select time', id }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const parsed = parseTimeString(value);
  const activeHour = parsed?.hour || '09';
  const activeMinute = parsed?.minute || '00';
  const activePeriod = parsed?.period || 'AM';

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

  const handleSelect = (part, val) => {
    const next = {
      hour: part === 'hour' ? val : activeHour,
      minute: part === 'minute' ? val : activeMinute,
      period: part === 'period' ? val : activePeriod
    };
    onChange(formatTimeParts(next));
  };

  const handleToggle = () => {
    setIsOpen((prev) => !prev);
  };

  const columnBtnStyle = (selected) => ({
    width: '100%',
    padding: '0.45rem 0.25rem',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    backgroundColor: selected ? 'var(--color-brand-600)' : 'transparent',
    color: selected ? '#ffffff' : 'var(--text-main)',
    fontWeight: selected ? 700 : 500,
    fontSize: '0.85rem',
    cursor: 'pointer',
    textAlign: 'center',
    transition: 'background-color 0.15s ease, color 0.15s ease'
  });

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
                {HOURS_12.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => handleSelect('hour', h)}
                    style={columnBtnStyle(parsed ? activeHour === h : false)}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>

            {/* Minutes Column */}
            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-subtle)', textAlign: 'center', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                Min
              </div>
              <div style={{ maxHeight: '165px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.15rem', paddingRight: '2px' }}>
                {MINUTES_60.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelect('minute', m)}
                    style={columnBtnStyle(parsed ? activeMinute === m : false)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* AM / PM Column */}
            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-subtle)', textAlign: 'center', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                Period
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                {PERIODS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleSelect('period', p)}
                    style={{
                      ...columnBtnStyle(parsed ? activePeriod === p : false),
                      border: '1px solid var(--border-color)',
                      padding: '0.55rem 0.25rem'
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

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
              onClick={() => {
                if (!value) {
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
