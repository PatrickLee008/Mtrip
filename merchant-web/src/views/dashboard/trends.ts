import type { EChartsOption } from 'echarts';
import { compactNumber } from '@/views/earnings/helpers';

export function trendOption(
  kind: 'revenue' | 'occupancy' | 'bookings',
  name: string,
  dates: string[],
  data: (number | null)[],
  emptyText: string,
): EChartsOption {
  const bars = kind === 'bookings';
  const percent = kind === 'occupancy';
  const color = kind === 'revenue' ? '#24a35a' : '#4169ed';
  if (!data.some(value => value != null && (!bars || value > 0))) {
    return { title: { text: emptyText, left: 'center', top: 'middle', textStyle: { fontSize: 12, fontWeight: 400, color: '#64748b' } } };
  }
  return {
    grid: { top: 14, right: 14, bottom: 20, left: 4, containLabel: true },
    tooltip: { trigger: 'axis', valueFormatter: value => percent ? `${value}%` : Number(value).toLocaleString() },
    xAxis: {
      type: 'category', data: dates, boundaryGap: bars,
      axisTick: { show: false }, axisLine: { show: false },
      axisLabel: { fontSize: 11, color: '#7b7d89', hideOverlap: true },
      splitLine: { show: !bars, lineStyle: { color: '#edf0f5', type: 'dashed' } },
    },
    yAxis: {
      type: 'value', splitNumber: 2, minInterval: 1, max: percent ? 100 : undefined,
      axisLabel: { fontSize: 11, color: '#7b7d89', formatter: percent ? '{value}%' : compactNumber },
      splitLine: { lineStyle: { color: '#edf0f5', type: 'dashed' } },
    },
    series: [bars ? {
      name, data, type: 'bar', barWidth: '78%', itemStyle: { color, borderRadius: [3, 3, 0, 0] },
    } : {
      name, data, type: 'line', smooth: true, symbol: percent ? 'circle' : 'none', symbolSize: 6,
      itemStyle: { color }, lineStyle: { color, width: 2 },
      areaStyle: percent ? undefined : {
        color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [
          { offset: 0, color: 'rgba(36,163,90,.18)' }, { offset: 1, color: 'rgba(36,163,90,0)' },
        ] },
      },
    }],
  };
}
