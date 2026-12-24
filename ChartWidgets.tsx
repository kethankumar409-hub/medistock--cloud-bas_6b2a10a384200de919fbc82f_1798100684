import { useEffect, useRef } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';

Chart.register(
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
);

export function StockDoughnutChart({
  inStock,
  lowStock,
  outOfStock,
}: {
  inStock: number;
  lowStock: number;
  outOfStock: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    chartRef.current = new Chart(canvasRef.current, {
      type: 'doughnut',
      data: {
        labels: ['In Stock', 'Low Stock', 'Out of Stock'],
        datasets: [
          {
            data: [inStock, lowStock, outOfStock],
            backgroundColor: ['#0E8A5C', '#D97706', '#DC2626'],
            borderWidth: 0,
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              usePointStyle: true,
              pointStyle: 'rectRounded',
              font: { family: 'DM Sans, sans-serif', size: 12 },
              color: '#334155',
              padding: 16,
            },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [inStock, lowStock, outOfStock]);

  return (
    <div className="relative h-60 w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}

export function MonthlyMovementChart({
  labels,
  stockIn,
  stockOut,
}: {
  labels: string[];
  stockIn: number[];
  stockOut: number[];
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    chartRef.current = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Stock In',
            data: stockIn,
            backgroundColor: '#0E8A5C',
            borderRadius: 5,
            maxBarThickness: 28,
          },
          {
            label: 'Stock Out',
            data: stockOut,
            backgroundColor: '#0F5FC2',
            borderRadius: 5,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              usePointStyle: true,
              pointStyle: 'rectRounded',
              font: { family: 'DM Sans, sans-serif', size: 12 },
              color: '#334155',
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#64748B', font: { family: 'JetBrains Mono, monospace', size: 11 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: '#EEF2F6' },
            ticks: { color: '#64748B', font: { family: 'JetBrains Mono, monospace', size: 11 } },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [labels, stockIn, stockOut]);

  return (
    <div className="relative h-60 w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}

export function CategoryBarChart({ data }: { data: Array<{ category: string; quantity: number }> }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    const top = data.slice(0, 6);
    chartRef.current = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels: top.map((d) => d.category),
        datasets: [
          {
            label: 'Available Units',
            data: top.map((d) => d.quantity),
            backgroundColor: '#2563EB',
            borderRadius: 4,
            maxBarThickness: 22,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: '#EEF2F6' },
            ticks: { color: '#64748B', font: { family: 'JetBrains Mono, monospace', size: 11 } },
          },
          y: {
            grid: { display: false },
            ticks: { color: '#334155', font: { family: 'DM Sans, sans-serif', size: 12 } },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [data]);

  return (
    <div className="relative h-56 w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}
