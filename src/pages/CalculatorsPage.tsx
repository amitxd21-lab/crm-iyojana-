import React, { useState } from 'react';
import { PageHeader } from '@/src/components/ui/primitives';
import {
  GoalSettingCalculatorPanel,
  SwpCalculatorPanel,
} from '@/src/components/calculators/GoalSwpCalculators';
import { cn } from '@/src/lib/utils';

export default function CalculatorsPage() {
  const [activeCalc, setActiveCalc] = useState<'goal' | 'swp'>('goal');

  return (
    <div className="space-y-5 max-w-5xl">
      <PageHeader
        title={activeCalc === 'goal' ? 'Financial Goal Planning (SIP)' : 'SWP Calculator'}
        subtitle={
          activeCalc === 'goal'
            ? "Calculate today's shortfall and the monthly SIP required to fulfill life goals in INR."
            : 'Plan systematic monthly withdrawals from an investment corpus and check longevity.'
        }
        actions={
          <div className="inline-flex items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg border border-slate-200/70 dark:border-slate-800">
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
              Goal Planning (SIP)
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

      {activeCalc === 'goal' ? <GoalSettingCalculatorPanel /> : <SwpCalculatorPanel />}
    </div>
  );
}
