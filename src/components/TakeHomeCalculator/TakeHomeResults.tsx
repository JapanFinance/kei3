// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import WarningIcon from '@mui/icons-material/Warning';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import React from 'react';

import type { FurusatoNozeiPlan } from '../../types/furusatoNozei';
import type { TakeHomeInputs, TakeHomeResultsWithFurusato } from '../../types/tax';
import {
  getFurusatoOneStopOutOfPocketCost,
  getFurusatoOutOfPocketCost,
  isHighOutOfPocketCost,
} from '../../utils/furusatoNozei';
import { useLoadMilestone } from '../../utils/loadMilestones';
import { simulateFurusatoNozei } from '../../utils/taxCalculations';
import FurusatoNozeiTab from './tabs/FurusatoNozei/FurusatoNozeiTab';
import SocialInsuranceTab from './tabs/SocialInsurance/SocialInsuranceTab';
import SummaryTab from './tabs/Summary/SummaryTab';
import TaxesTab from './tabs/Taxes/TaxesTab';

interface DetailedTaxResultsProps {
  results: TakeHomeResultsWithFurusato;
  inputs: TakeHomeInputs;
}

// The full wordings stop fitting at different container widths in the two tab
// padding regimes: they need 469px of container at the desktop padding and
// 419px at the mobile padding (measured 2026-07, bold; Arial and Segoe UI
// fallbacks measure the same or narrower), so each regime gets its own
// threshold, ~3.5% above the need for rendering variance. The 600px media
// split must match the viewport breakpoint where the tab padding changes.
// The Furusato Nozei warning icon (16px plus its 4px margin) raises both
// thresholds by 20px while it shows.
const narrowTabs = (styles: Record<string, string>, furusatoWarning: boolean) => ({
  [`@container (max-width: ${furusatoWarning ? 455 : 435}px)`]: styles,
  '@media (min-width: 600px)': {
    [`@container (max-width: ${furusatoWarning ? 505 : 485}px)`]: styles,
  },
});

// Long tab wordings shorten by dropping their trailing words, which a container
// query hides. Deciding in CSS rather than from a width measured after mount
// means the wording that survives is already in place at first paint, so the
// tab strip never re-lays-out. `display: none` also keeps the dropped words out
// of the accessible name.
const TAB_LABELS: readonly { head: string; tail?: string }[] = [
  { head: 'Summary' },
  { head: 'Social', tail: ' Insurance' },
  { head: 'Taxes' },
  { head: 'Furusato', tail: ' Nozei' },
];

const renderTabLabel = (
  { head, tail }: (typeof TAB_LABELS)[number],
  furusatoWarningTitle: string | undefined,
) => {
  const furusatoWarning = furusatoWarningTitle !== undefined;
  return (
    // A single element keeps the wording on one line: MUI lays a Tab's children
    // out as a flex column, so a bare text node and the tail would stack.
    <span>
      {head}
      {tail && (
        <Box component="span" sx={narrowTabs({ display: 'none' }, furusatoWarning)}>
          {tail}
        </Box>
      )}
      {furusatoWarningTitle && head === 'Furusato' && (
        <WarningIcon
          titleAccess={furusatoWarningTitle}
          color="warning"
          sx={{ ml: 0.5, fontSize: '1rem', verticalAlign: 'text-bottom' }}
        />
      )}
    </span>
  );
};

const TakeHomeResultsDisplay: React.FC<DetailedTaxResultsProps> = ({ results, inputs }) => {
  useLoadMilestone('results-rendered');

  const [currentTab, setCurrentTab] = React.useState(0);
  const [furusatoPlan, setFurusatoPlan] = React.useState<FurusatoNozeiPlan>({});

  const hasCustomFurusatoPlan =
    furusatoPlan.donationAmount !== undefined || furusatoPlan.giftEconomicBenefit !== undefined;
  const activeFurusatoNozei = React.useMemo(
    () =>
      hasCustomFurusatoPlan && results.furusatoNozei.limit > 0
        ? simulateFurusatoNozei(inputs, furusatoPlan)
        : results.furusatoNozei,
    [hasCustomFurusatoPlan, results.furusatoNozei, inputs, furusatoPlan],
  );

  const highTaxReturnOutOfPocket = isHighOutOfPocketCost(
    getFurusatoOutOfPocketCost(activeFurusatoNozei),
  );
  const oneStopOutOfPocket = getFurusatoOneStopOutOfPocketCost(activeFurusatoNozei);
  const highOneStopOutOfPocket =
    oneStopOutOfPocket !== undefined && isHighOutOfPocketCost(oneStopOutOfPocket);
  const oneStopEligible = activeFurusatoNozei.oneStop?.eligible === true;
  const oneStopAvoidsHighCost =
    oneStopEligible && highTaxReturnOutOfPocket && !highOneStopOutOfPocket;
  const taxReturnAvoidsHighCost =
    oneStopEligible && highOneStopOutOfPocket && !highTaxReturnOutOfPocket;
  const highOutOfPocketCost = highTaxReturnOutOfPocket || highOneStopOutOfPocket;
  const hasTemporaryIncomeEffect = (activeFurusatoNozei.temporaryIncomeEffect?.total ?? 0) !== 0;
  const tempIncomeLabel = activeFurusatoNozei.giftTemporaryIncome.isEstimated
    ? 'estimated taxable temporary income'
    : 'taxable temporary income';
  const furusatoWarningTitle =
    highOutOfPocketCost && hasTemporaryIncomeEffect
      ? `High out-of-pocket cost and ${tempIncomeLabel}`
      : oneStopAvoidsHighCost
        ? 'High out-of-pocket cost when filing a tax return'
        : taxReturnAvoidsHighCost
          ? 'High out-of-pocket cost when using One-Stop'
          : highOutOfPocketCost
            ? 'High out-of-pocket cost'
            : hasTemporaryIncomeEffect
              ? activeFurusatoNozei.giftTemporaryIncome.isEstimated
                ? 'Estimated taxable temporary income'
                : 'Taxable temporary income'
              : undefined;
  const furusatoWarning = furusatoWarningTitle !== undefined;

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setCurrentTab(newValue);
  };

  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 1.2, sm: 2 },
        bgcolor: 'background.paper',
        borderRadius: 3,
        boxShadow: 2,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        maxWidth: '100%',
        width: '100%',
        mx: 'auto',
      }}
    >
      <Typography
        variant="h6"
        component="h2"
        sx={{
          fontSize: { xs: '1.08rem', sm: '1.3rem' },
          mb: { xs: 0.7, sm: 1.2 },
          fontWeight: 700,
        }}
      >
        Take-Home Pay Breakdown
      </Typography>

      <Box
        sx={{
          borderBottom: 1,
          borderColor: 'divider',
          mb: 2,
          containerType: 'inline-size',
        }}
      >
        <Tabs
          value={currentTab}
          onChange={handleTabChange}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            minHeight: { xs: 36, sm: 48 },
            '& .MuiTab-root': {
              fontSize: '0.9rem',
              // Bold restores the apparent weight the labels had while they
              // rendered uppercase; uniform across states so selecting a tab
              // never changes tab widths.
              fontWeight: 700,
              // MUI's default 90px tab min-width plus bold short wordings fills
              // the narrowest two-column container (363px) to the last pixel;
              // 72px keeps the floor below every wording so tabs size to text.
              minWidth: 72,
              minHeight: { xs: 36, sm: 48 },
              padding: { xs: '6px 8px', sm: '12px 16px' },
              ...narrowTabs({ fontSize: '0.8rem' }, furusatoWarning),
            },
          }}
        >
          {TAB_LABELS.map((label, index) => (
            <Tab
              key={label.head}
              label={renderTabLabel(label, furusatoWarningTitle)}
              id={`tab-${index}`}
              aria-controls={`tabpanel-${index}`}
            />
          ))}
        </Tabs>
      </Box>

      <Box sx={{ flexGrow: 1, overflow: 'auto' }}>
        {currentTab === 0 && (
          <Box role="tabpanel" id="tabpanel-0" aria-labelledby="tab-0">
            <SummaryTab results={results} />
          </Box>
        )}
        {currentTab === 1 && (
          <Box role="tabpanel" id="tabpanel-1" aria-labelledby="tab-1">
            <SocialInsuranceTab results={results} inputs={inputs} />
          </Box>
        )}
        {currentTab === 2 && (
          <Box role="tabpanel" id="tabpanel-2" aria-labelledby="tab-2">
            <TaxesTab results={results} inputs={inputs} />
          </Box>
        )}
        {currentTab === 3 && (
          <Box role="tabpanel" id="tabpanel-3" aria-labelledby="tab-3">
            <FurusatoNozeiTab
              results={results}
              furusatoNozei={activeFurusatoNozei}
              furusatoPlan={furusatoPlan}
              onFurusatoPlanChange={setFurusatoPlan}
            />
          </Box>
        )}
      </Box>
    </Paper>
  );
};

// App's urgent render passes the previous results unchanged; memo lets it skip this panel.
export default React.memo(TakeHomeResultsDisplay);
