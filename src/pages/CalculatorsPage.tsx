import React, { useState } from 'react';
import { PageHeader } from '@/src/components/ui/primitives';
import {
  GoalSettingCalculatorPanel,
  StandardSipCalculatorPanel,
  SwpCalculatorPanel,
} from '@/src/components/calculators/GoalSwpCalculators';
import { cn } from '@/src/lib/utils';

export default function CalculatorsPage() {
  const [activeCalc, setActiveCalc] = useState<'sip' | 'goal' | 'swp'>('sip');

  const headerMeta =
    activeCalc === 'sip'
      ? {
          title: 'SIP Calculator',
          subtitle:
            'Calculate returns on your monthly SIP or Lumpsum investment using the standard compounding formula.',
        }
      : activeCalc === 'goal'
      ? {
          title: 'Financial Goal Planning (SIP)',
          subtitle:
            "Calculate today's shortfall and the monthly SIP required to fulfill life goals in INR.",
        }
      : {
          title: 'SWP Calculator',
          subtitle:
            'Plan systematic monthly withdrawals from an investment corpus and check longevity.',
        };

  return (
    <div className="space-y-5 max-w-5xl">
      <PageHeader
        title={headerMeta.title}
        subtitle={headerMeta.subtitle}
        actions={
          <div className="inline-flex items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg border border-slate-200/70 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveCalc('sip')}
              className={cn(
                'px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
                activeCalc === 'sip'
                  ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-[#14243A] dark:hover:text-white'
              )}
            >
              SIP Calculator
            </button>
            <button
              type="button"
              onClick={() => setActiveCalc('goal')}
              className={cn(
                'px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
                activeCalc === 'goal'
                  ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-[#14243A] dark:hover:text-white'
              )}
            >
              Goal Planning
            </button>
            <button
              type="button"
              onClick={() => setActiveCalc('swp')}
              className={cn(
                'px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
                activeCalc === 'swp'
                  ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-[#14243A] dark:hover:text-white'
              )}
            >
              SWP Calculator
            </button>
          </div>
        }
      />

      {activeCalc === 'sip' ? (
        <StandardSipCalculatorPanel />
      ) : activeCalc === 'goal' ? (
        <GoalSettingCalculatorPanel />
      ) : (
        <SwpCalculatorPanel />
      )}
    </div>
  );
}
