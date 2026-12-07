// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

export const fieldLabelSx = {
  fontSize: '0.97rem',
  fontWeight: 500,
  display: 'flex',
  alignItems: 'center',
} as const;

export const sharedInputSx = {
  '& .MuiInputBase-root': {
    fontSize: { xs: '1rem', sm: '1.05rem' },
    py: { xs: 0.3, sm: 0.5 },
    minHeight: 36, // consistent height
  },
  '& .MuiInputBase-input': {
    fontSize: { xs: '0.97rem', sm: '1rem' },
    py: { xs: 0.3, sm: 0.5 },
  },
} as const;
