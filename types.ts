export interface ScriptOptions {
	buyOnly: boolean
	threshold: number
}

export interface Holdings {
	[stockName: string]: { quantity: number; closingPrice: number; closingValue: number }
}

export interface TargetWeights {
	[stockName: string]: number
}

export interface RebalancingAction {
	stock: string
	currentPct: number
	targetPct: number
	action: string
	amount: number
}
