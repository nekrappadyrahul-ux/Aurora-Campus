// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatCard, StatusLabel } from '../src/components/ui/Primitives.tsx';

describe('ERP UI Primitives', () => {
  it('renders StatCard with tabular metric and label', () => {
    render(<StatCard label="Cumulative CGPA" value="8.92" detail="Verified standing" tone="positive" />);
    expect(screen.getByText('Cumulative CGPA')).toBeInTheDocument();
    expect(screen.getByText('8.92')).toBeInTheDocument();
    expect(screen.getByText('Verified standing')).toBeInTheDocument();
  });

  it('renders accessible StatusLabel text without static pill clutter', () => {
    render(<StatusLabel status="HOD_APPROVED" />);
    expect(screen.getByText('HOD APPROVED')).toBeInTheDocument();
  });
});
