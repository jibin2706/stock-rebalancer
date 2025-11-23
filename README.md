# Stock Portfolio Rebalancer

A TypeScript tool to help you rebalance your stock portfolio based on target weight allocations.

## Features

- **Smart Rebalancing**: Calculate portfolio rebalancing actions (BUY/SELL shares)
- **Allocation Analysis**: Compare current allocation vs target allocation with percentage-based calculations
- **Precise Recommendations**: Show exact number of shares to trade
- **Flexible Modes**: Buy-only mode to avoid triggering capital gains taxes
- **Configurable Threshold**: Set minimum rupee difference to trigger actions
- **Selective Portfolio**: Only rebalance stocks in your target weights, ignore others
- **Validation**: Automatic validation of target weights and data integrity
- **Detailed Reports**: Comprehensive summary with total buy/sell amounts and net cash needed

## Requirements

- [Bun](https://bun.sh/) runtime

## Installation

1. Clone or download this repository
2. Ensure Bun is installed:
   ```bash
   curl -fsSL https://bun.sh/install | bash
   ```

## Usage

```bash
bun rebalance.ts <holdings-file.csv> <target-weights.csv> [options]
```

### Options

| Option | Description | Default |
|--------|-------------|---------|
| `--buy-only` | Only show BUY actions, never sell stocks | disabled |
| `--threshold=<amount>` | Minimum difference in ₹ to trigger an action | 100 |

### Examples

**Basic usage:**
```bash
bun rebalance.ts example-holdings.csv example-weights.csv
```

**Buy-only mode (avoid selling stocks):**
```bash
bun rebalance.ts Stocks_Holdings_Statement.csv stock-weight.csv --buy-only
```

**Custom threshold (only rebalance if difference > ₹500):**
```bash
bun rebalance.ts Stocks_Holdings_Statement.csv stock-weight.csv --threshold=500
```

**Combine options:**
```bash
bun rebalance.ts Stocks_Holdings_Statement.csv stock-weight.csv --buy-only --threshold=200
```

## CSV File Formats

### Holdings File

Your current stock holdings CSV should have these columns:

| Column Name | Description | Example |
|-------------|-------------|---------|
| Stock Name | Name of the stock | RELIANCE INDUSTRIES LTD |
| ISIN | Stock identifier | INE002A01018 |
| Quantity | Number of shares owned | 50 |
| Average buy price | Your average purchase price | 1250.00 |
| Buy value | Total invested amount | 62500 |
| Closing price | Current market price | 1300.00 |
| Closing value | Current market value | 65000 |
| Unrealised P&L | Profit/Loss | 2500 |

**Sample:**
```csv
Stock Name,ISIN,Quantity,Average buy price,Buy value,Closing price,Closing value,Unrealised P&L
RELIANCE INDUSTRIES LTD,INE002A01018,50,1250.00,62500,1300.00,65000,2500
INFOSYS LIMITED,INE009A01021,100,1400.00,140000,1450.00,145000,5000
```

### Target Weights File

Your desired portfolio allocation CSV should have these columns:

| Column Name | Description | Example |
|-------------|-------------|---------|
| Stock Name | Name of the stock | RELIANCE INDUSTRIES LTD |
| Weight | Raw weight (any number) | 20 |
| Normalized Weight | Percentage of portfolio | 20.00 |

**Note:** Normalized weights should add up to 100. The script will warn you if they don't.

**Sample:**
```csv
Stock Name,Weight,Normalized Weight
RELIANCE INDUSTRIES LTD,20,20.00
INFOSYS LIMITED,25,25.00
TCS LIMITED,30,30.00
HDFC BANK LIMITED,25,25.00
```

## Output

The script generates a detailed rebalancing report with:
- Total portfolio value (all stocks)
- Targeted portfolio value (only stocks in target weights)
- Stock-by-stock analysis with actions
- List of ignored stocks (not in target weights)
- Summary of total buy/sell amounts

**Example output:**

```
================================================================================
STOCK REBALANCING REPORT
================================================================================

Total Portfolio Value: ₹4,97,750.00

Targeted Portfolio Value (stocks in target weights): ₹4,25,250.00

--------------------------------------------------------------------------------
Stock Name                      Current %   Target %       Action      Amount (₹)
--------------------------------------------------------------------------------
HDFC BANK LIMITED                  27.34%     25.00%       SELL 6      -9,937.50
INFOSYS LIMITED                    34.10%     25.00%      SELL 26     -38,687.50
RELIANCE INDUSTRIES LTD            15.29%     20.00%       BUY 15      20,050.00
TCS LIMITED                        23.28%     30.00%        BUY 8      28,575.00
--------------------------------------------------------------------------------

================================================================================
IGNORED STOCKS (not in target weights)
================================================================================
ASIAN PAINTS LIMITED           Value: ₹   72,500.00
================================================================================

================================================================================
SUMMARY
================================================================================
Total amount to BUY:  ₹48,625.00
Total amount to SELL: ₹48,625.00
Net cash needed:      ₹0.00
================================================================================
```

## Understanding the Report

- **Total Portfolio Value**: Sum of all stocks in your holdings
- **Targeted Portfolio Value**: Sum of only the stocks present in your target weights
- **Current %**: Current allocation percentage (calculated from targeted portfolio value)
- **Target %**: Your desired allocation percentage
- **Action**: What to do (BUY/SELL with number of shares, or HOLD)
- **Amount**: Rupee value difference (positive = buy, negative = sell)
- **Ignored Stocks**: Stocks in your portfolio but not in target weights (e.g., ETFs, other investments)
- **Summary**: Total amounts and net cash required

### Important: Percentage Calculation

The script calculates percentages based **only on stocks in your target weights**, not your entire portfolio. This means:
- If you have ETFs or other stocks not in target weights, they don't affect the percentages
- You can maintain separate investments alongside your rebalanced portfolio
- Percentages are relative to the subset you're actively rebalancing

## Important Notes

### Data Requirements
- **Exact name matching**: Stock names must match exactly between both CSV files (case-sensitive)
- **CSV format**: Supports quoted fields (e.g., `"COMPANY, INC"` works correctly)
- The script uses closing prices from your holdings file for all calculations

### Validation & Error Handling
- **Target weights validation**: Warns if weights don't sum to ~100%
- **File validation**: Checks if files exist and contain valid data
- **Data validation**: Warns about invalid prices or quantities
- **Division by zero protection**: Handles edge cases gracefully

### Threshold Behavior
- Default threshold: ₹100 (customize with `--threshold=<amount>`)
- Differences below threshold are marked as HOLD to avoid:
  - Unnecessary transaction costs
  - Small, insignificant trades
  - Over-trading your portfolio

### Buy-Only Mode
- Use `--buy-only` to avoid selling stocks (prevents triggering capital gains taxes)
- Overweight stocks will show as HOLD instead of SELL
- Net cash needed will be higher as you're only buying, not rebalancing via selling

## Example Files

Example files are provided to help you get started:
- `example-holdings.csv` - Sample holdings file with 5 stocks
- `example-weights.csv` - Sample target weights file

### Quick Start

**Try the examples:**
```bash
# Basic rebalancing
bun rebalance.ts example-holdings.csv example-weights.csv

# Buy-only mode
bun rebalance.ts example-holdings.csv example-weights.csv --buy-only

# With custom threshold
bun rebalance.ts example-holdings.csv example-weights.csv --threshold=1000
```

## Use Cases

### Tax-Efficient Rebalancing
```bash
# Only buy, never sell (avoid capital gains tax)
bun rebalance.ts holdings.csv weights.csv --buy-only
```

### High-Value Portfolio
```bash
# Only trigger actions for differences > ₹5,000
bun rebalance.ts holdings.csv weights.csv --threshold=5000
```

### Conservative Rebalancing
```bash
# Combine buy-only with higher threshold
bun rebalance.ts holdings.csv weights.csv --buy-only --threshold=2000
```

## License

MIT
