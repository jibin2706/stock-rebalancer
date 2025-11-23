import type { Holdings, RebalancingAction, ScriptOptions, TargetWeights } from './types'

const SEPARATOR_WIDTH = 80
const STOCK_NAME_WIDTH = 30
const PERCENTAGE_WIDTH = 10
const ACTION_WIDTH = 12
const AMOUNT_WIDTH = 15
const DEFAULT_THRESHOLD = 100 // Minimum difference in rupees to trigger an action

// Utility functions
function formatCurrency(amount: number) {
	return amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatPercentage(value: number) {
	return value.toFixed(2)
}

function parseCSVLine(line: string) {
	const result: string[] = []
	let current = ''
	let inQuotes = false

	for (let i = 0; i < line.length; i++) {
		const char = line[i]
		if (char === '"') {
			inQuotes = !inQuotes
		} else if (char === ',' && !inQuotes) {
			result.push(current.trim())
			current = ''
		} else {
			current += char
		}
	}
	result.push(current.trim())
	return result
}

async function readHoldings(filename: string) {
	try {
		const file = Bun.file(filename)
		const exists = await file.exists()
		if (!exists) {
			throw new Error(`Holdings file not found: ${filename}`)
		}

		const text = await file.text()
		const lines = text.trim().split('\n')

		if (lines.length < 2) {
			throw new Error('Holdings file appears to be empty or has no data rows')
		}

		const holdings: Holdings = {}
		let totalValue = 0

		// Skip header
		for (let i = 1; i < lines.length; i++) {
			const line = lines[i]
			if (!line?.trim()) continue

			const parts = parseCSVLine(line)
			const stockName = parts[0]?.trim()
			if (!stockName) continue

			const quantity = parseInt(parts[2] ?? '0')
			const closingPrice = parseFloat((parts[5] ?? '0').replace(/,/g, ''))
			const closingValue = parseFloat((parts[6] ?? '0').replace(/,/g, ''))

			if (isNaN(closingPrice) || isNaN(closingValue)) {
				console.warn(`Warning: Invalid data for ${stockName}, skipping`)
				continue
			}

			holdings[stockName] = {
				quantity,
				closingPrice,
				closingValue,
			}
			totalValue += closingValue
		}

		if (Object.keys(holdings).length === 0) {
			throw new Error('No valid holdings found in file')
		}

		return { holdings, totalValue }
	} catch (error) {
		if (error instanceof Error) {
			throw error
		}
		throw new Error(`Failed to read holdings file: ${error}`)
	}
}

async function readTargetWeights(filename: string) {
	try {
		const file = Bun.file(filename)
		const exists = await file.exists()
		if (!exists) {
			throw new Error(`Target weights file not found: ${filename}`)
		}

		const text = await file.text()
		const lines = text.trim().split('\n')

		if (lines.length < 2) {
			throw new Error('Target weights file appears to be empty or has no data rows')
		}

		const weights: TargetWeights = {}
		let totalWeight = 0

		// Skip header
		for (let i = 1; i < lines.length; i++) {
			const line = lines[i]
			if (!line?.trim()) continue

			const parts = parseCSVLine(line)
			const stockName = parts[0]?.trim()
			if (!stockName) continue

			const normalizedWeight = parseFloat(parts[2] ?? '0')

			if (isNaN(normalizedWeight) || normalizedWeight < 0) {
				console.warn(`Warning: Invalid weight for ${stockName}, skipping`)
				continue
			}

			weights[stockName] = normalizedWeight
			totalWeight += normalizedWeight
		}

		if (Object.keys(weights).length === 0) {
			throw new Error('No valid target weights found in file')
		}

		// Validate that weights sum to approximately 100%
		if (Math.abs(totalWeight - 100) > 0.1) {
			console.warn(`\n⚠️  Warning: Target weights sum to ${formatPercentage(totalWeight)}% (expected 100%)\n`)
		}

		return weights
	} catch (error) {
		if (error instanceof Error) {
			throw error
		}
		throw new Error(`Failed to read target weights file: ${error}`)
	}
}

function calculateIterativeRebalancing(
	holdings: Holdings,
	targetWeights: TargetWeights,
	options: ScriptOptions
): { actions: Map<string, { shares: number; amount: number }>; finalPortfolio: Holdings } {
	const MAX_ITERATIONS = 10
	let currentHoldings = structuredClone(holdings)
	const cumulativeActions = new Map<string, { shares: number; amount: number }>()

	// Initialize cumulative actions
	for (const stock of Object.keys(targetWeights)) {
		cumulativeActions.set(stock, { shares: 0, amount: 0 })
	}

	for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
		// Calculate current targeted total
		let targetedTotalValue = 0
		for (const stock of Object.keys(targetWeights)) {
			const holding = currentHoldings[stock]
			if (holding) {
				targetedTotalValue += holding.closingValue
			}
		}

		if (targetedTotalValue === 0) break

		let hasChanges = false

		// Calculate what needs to be bought/sold
		for (const [stock, targetPct] of Object.entries(targetWeights)) {
			const targetValue = (targetPct / 100) * targetedTotalValue
			const holding = currentHoldings[stock]

			if (holding) {
				const currentValue = holding.closingValue
				const difference = targetValue - currentValue

				if (Math.abs(difference) >= options.threshold) {
					let shares = 0

					if (difference > 0) {
						// Buy
						shares = Math.floor(difference / holding.closingPrice)
					} else if (!options.buyOnly) {
						// Sell (only if not in buy-only mode)
						shares = -Math.floor(Math.abs(difference) / holding.closingPrice)
					}

					if (shares !== 0) {
						hasChanges = true
						const amount = shares * holding.closingPrice

						// Update cumulative actions
						const action = cumulativeActions.get(stock)!
						action.shares += shares
						action.amount += amount

						// Update hypothetical portfolio
						currentHoldings[stock] = {
							quantity: holding.quantity + shares,
							closingPrice: holding.closingPrice,
							closingValue: holding.closingValue + amount,
						}
					}
				}
			}
		}

		// If no changes needed, we've converged
		if (!hasChanges) break
	}

	return { actions: cumulativeActions, finalPortfolio: currentHoldings }
}

function calculateRebalancing(
	holdings: Holdings,
	targetWeights: TargetWeights,
	totalValue: number,
	options: ScriptOptions
) {
	console.log('='.repeat(SEPARATOR_WIDTH))
	console.log('STOCK REBALANCING REPORT')
	if (options.buyOnly) console.log('(BUY-ONLY MODE - No stocks will be sold)')
	if (options.iterative) console.log('(ITERATIVE MODE - Accounts for portfolio value changes)')
	console.log('='.repeat(SEPARATOR_WIDTH))
	console.log(`\nTotal Portfolio Value: ₹${formatCurrency(totalValue)}\n`)

	// Use iterative rebalancing if requested
	const iterativeResult = options.iterative ? calculateIterativeRebalancing(holdings, targetWeights, options) : null

	// Calculate total value only for stocks in target weights
	let targetedTotalValue = 0
	const workingHoldings = iterativeResult ? iterativeResult.finalPortfolio : holdings

	for (const stock of Object.keys(targetWeights)) {
		const holding = workingHoldings[stock]
		if (holding) {
			targetedTotalValue += holding.closingValue
		}
	}

	if (targetedTotalValue === 0) {
		console.error('\n⚠️  Error: No stocks from target weights found in your portfolio.')
		console.error('Please ensure stock names match exactly between both files.\n')
		return
	}

	const initialTargetedValue = Object.keys(targetWeights).reduce((sum, stock) => {
		const holding = holdings[stock]
		return sum + (holding?.closingValue ?? 0)
	}, 0)

	console.log(`Targeted Portfolio Value (stocks in target weights): ₹${formatCurrency(initialTargetedValue)}`)
	if (options.iterative && targetedTotalValue !== initialTargetedValue) {
		console.log(
			`Final Portfolio Value (after rebalancing): ₹${formatCurrency(targetedTotalValue)} (${
				targetedTotalValue > initialTargetedValue ? '+' : ''
			}${formatCurrency(targetedTotalValue - initialTargetedValue)})\n`
		)
	} else {
		console.log()
	}

	// Calculate current allocation based on targeted total only
	const currentAllocation: { [key: string]: number } = {}
	for (const [stock, data] of Object.entries(holdings)) {
		const weight = targetWeights[stock]
		if (weight !== undefined) {
			currentAllocation[stock] = (data.closingValue / initialTargetedValue) * 100
		}
	}

	const rebalancingActions: RebalancingAction[] = []

	console.log('-'.repeat(SEPARATOR_WIDTH))
	console.log(
		`${'Stock Name'.padEnd(STOCK_NAME_WIDTH)} ${'Current %'.padStart(PERCENTAGE_WIDTH)} ${'Target %'.padStart(
			PERCENTAGE_WIDTH
		)} ${'Action'.padStart(ACTION_WIDTH)} ${'Amount (₹)'.padStart(AMOUNT_WIDTH)}`
	)
	console.log('-'.repeat(SEPARATOR_WIDTH))

	// Process stocks in target weights
	const sortedStocks = Object.entries(targetWeights).sort((a, b) => a[0].localeCompare(b[0]))

	for (const [stock, targetPct] of sortedStocks) {
		const holding = holdings[stock]

		if (holding) {
			const currentPct = currentAllocation[stock] ?? 0

			let actionStr: string
			let actionAmount: number
			let shares: number

			if (iterativeResult) {
				// Use iterative results
				const action = iterativeResult.actions.get(stock)
				shares = action?.shares ?? 0
				actionAmount = action?.amount ?? 0

				if (shares === 0) {
					actionStr = 'HOLD'
				} else if (shares > 0) {
					actionStr = `BUY ${shares}`
				} else {
					actionStr = `SELL ${Math.abs(shares)}`
				}
			} else {
				// Use simple one-shot calculation
				const targetValue = (targetPct / 100) * initialTargetedValue
				const currentValue = holding.closingValue
				const difference = targetValue - currentValue

				actionAmount = difference

				if (Math.abs(difference) < options.threshold) {
					actionStr = 'HOLD'
					actionAmount = 0
				} else if (difference > 0) {
					shares = Math.floor(difference / holding.closingPrice)
					actionStr = shares > 0 ? `BUY ${shares}` : 'HOLD'
					if (shares === 0) actionAmount = 0
				} else {
					// Sell scenario
					if (options.buyOnly) {
						actionStr = 'HOLD'
						actionAmount = 0
					} else {
						shares = Math.floor(Math.abs(difference) / holding.closingPrice)
						actionStr = shares > 0 ? `SELL ${shares}` : 'HOLD'
						if (shares === 0) actionAmount = 0
					}
				}
			}

			rebalancingActions.push({
				stock,
				currentPct,
				targetPct,
				action: actionStr,
				amount: actionAmount,
			})

			console.log(
				`${stock.padEnd(STOCK_NAME_WIDTH)} ${formatPercentage(currentPct).padStart(
					PERCENTAGE_WIDTH - 1
				)}% ${formatPercentage(targetPct).padStart(PERCENTAGE_WIDTH - 1)}% ${actionStr.padStart(
					ACTION_WIDTH
				)} ${formatCurrency(actionAmount).padStart(AMOUNT_WIDTH - 1)}`
			)
		} else {
			// Stock not in portfolio
			const targetValue = (targetPct / 100) * initialTargetedValue
			console.log(`\n⚠️  Warning: ${stock} not in portfolio. Cannot determine market price.`)
			console.log(`   Target allocation: ${formatPercentage(targetPct)}% (₹${formatCurrency(targetValue)})\n`)
		}
	}

	console.log('-'.repeat(SEPARATOR_WIDTH))

	// Show stocks in portfolio but not in target
	const ignoredStocks = Object.keys(holdings).filter((stock) => !(stock in targetWeights))

	if (ignoredStocks.length > 0) {
		console.log('\n' + '='.repeat(SEPARATOR_WIDTH))
		console.log('IGNORED STOCKS (not in target weights)')
		console.log('='.repeat(SEPARATOR_WIDTH))
		for (const stock of ignoredStocks.sort()) {
			const holding = holdings[stock]
			if (holding) {
				const currentValue = holding.closingValue
				console.log(`${stock.padEnd(STOCK_NAME_WIDTH)} Value: ₹${formatCurrency(currentValue).padStart(12)}`)
			}
		}
		console.log('='.repeat(SEPARATOR_WIDTH))
	}

	// Summary
	console.log('\n' + '='.repeat(SEPARATOR_WIDTH))
	console.log('SUMMARY')
	console.log('='.repeat(SEPARATOR_WIDTH))

	const totalBuy = rebalancingActions
		.filter((action) => action.amount > 0)
		.reduce((sum, action) => sum + action.amount, 0)

	const totalSell = rebalancingActions
		.filter((action) => action.amount < 0)
		.reduce((sum, action) => sum + Math.abs(action.amount), 0)

	console.log(`Total amount to BUY:  ₹${formatCurrency(totalBuy)}`)
	console.log(`Total amount to SELL: ₹${formatCurrency(totalSell)}`)
	console.log(`Net cash needed:      ₹${formatCurrency(totalBuy - totalSell)}`)
	console.log('='.repeat(SEPARATOR_WIDTH))
}

async function main() {
	const args = process.argv.slice(2)

	// Parse flags
	const buyOnly = args.includes('--buy-only')
	const iterative = args.includes('--iterative')

	// Parse threshold flag
	let threshold = DEFAULT_THRESHOLD
	const thresholdIndex = args.findIndex((arg) => arg.startsWith('--threshold='))
	if (thresholdIndex !== -1) {
		const thresholdValue = parseFloat(args[thresholdIndex]?.split('=')[1] ?? '')
		if (!isNaN(thresholdValue) && thresholdValue >= 0) {
			threshold = thresholdValue
		} else {
			console.error('Error: Invalid threshold value. Must be a positive number.')
			process.exit(1)
		}
	}

	const fileArgs = args.filter((arg) => !arg.startsWith('--'))

	if (fileArgs.length !== 2) {
		console.log('Usage: bun rebalance.ts <holdings.csv> <target-weights.csv> [options]')
		console.log('\nOptions:')
		console.log('  --buy-only              Only show BUY actions, do not sell any stocks')
		console.log('  --threshold=<amount>    Minimum difference in ₹ to trigger action (default: 100)')
		console.log('  --iterative             Use iterative rebalancing (accounts for portfolio value changes)')
		console.log('\nExamples:')
		console.log('  bun rebalance.ts Stocks_Holdings_Statement.csv stock-weight.csv')
		console.log('  bun rebalance.ts Stocks_Holdings_Statement.csv stock-weight.csv --buy-only')
		console.log('  bun rebalance.ts Stocks_Holdings_Statement.csv stock-weight.csv --threshold=500')
		console.log('  bun rebalance.ts Stocks_Holdings_Statement.csv stock-weight.csv --iterative')
		console.log(
			'  bun rebalance.ts Stocks_Holdings_Statement.csv stock-weight.csv --buy-only --threshold=200 --iterative'
		)
		process.exit(1)
	}

	const holdingsFile = fileArgs[0]
	const weightsFile = fileArgs[1]

	if (!holdingsFile || !weightsFile) {
		console.error('Error: Both holdings and weights files are required')
		process.exit(1)
	}

	const options: ScriptOptions = { buyOnly, threshold, iterative }

	try {
		const { holdings, totalValue } = await readHoldings(holdingsFile)
		const targetWeights = await readTargetWeights(weightsFile)
		calculateRebalancing(holdings, targetWeights, totalValue, options)
	} catch (error) {
		if (error instanceof Error) {
			console.error(`Error: ${error.message}`)
		} else {
			console.error(`Error: ${error}`)
		}
		process.exit(1)
	}
}

main()
