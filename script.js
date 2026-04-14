/**
 * Main application logic for Regex to ε-NFA & DFA Converter
 * 
 * Flow:
 * 1. Shunting Yard Algorithm (Infix -> Postfix)
 * 2. Thompson's Construction (Postfix -> ε-NFA)
 * 3. Subset Construction (ε-NFA -> DFA)
 * 4. Cytoscape Graph Rendering
 */

const EPSILON = 'ε';

// --- 🎯 Regex Parser (Shunting Yard) ---
function infixToPostfix(regex) {
    let output = [];
    let stack = [];
    
    // Operator Precedence: * > . > |
    const precedence = {
        '*': 3,
        '.': 2,
        '|': 1,
        '(': 0
    };

    for (let c of regex) {
        if (/[a-zA-Z0-9]/.test(c)) {
            output.push(c);
        } else if (c === '(') {
            stack.push(c);
        } else if (c === ')') {
            while (stack.length > 0 && stack[stack.length - 1] !== '(') {
                output.push(stack.pop());
            }
            if (stack.length === 0) throw new Error("Unbalanced parentheses.");
            stack.pop(); // Discard '('
        } else {
            while (stack.length > 0 && precedence[stack[stack.length - 1]] >= precedence[c]) {
                output.push(stack.pop());
            }
            stack.push(c);
        }
    }
    
    while (stack.length > 0) {
        let op = stack.pop();
        if (op === '(') throw new Error("Unbalanced parentheses.");
        output.push(op);
    }
    
    return output.join('');
}


// --- 🧠 Thompson's Construction (ε-NFA) ---

let nfaStateCounter = 0;
function getNewState() {
    return 'q' + (nfaStateCounter++);
}

class Transition {
    constructor(from, to, symbol) {
        this.from = from;
        this.to = to;
        this.symbol = symbol;
    }
}

class NFA {
    constructor(start, accept) {
        this.startState = start;
        this.acceptState = accept;
        this.states = new Set([start, accept]);
        this.transitions = [];
    }
    addState(s) { this.states.add(s); }
}

function createSymbolNFA(symbol) {
    let s = getNewState();
    let a = getNewState();
    let nfa = new NFA(s, a);
    nfa.transitions.push(new Transition(s, a, symbol));
    return nfa;
}

function createUnionNFA(nfa1, nfa2) {
    let s = getNewState();
    let a = getNewState();
    let nfa = new NFA(s, a);
    
    nfa1.states.forEach(state => nfa.addState(state));
    nfa2.states.forEach(state => nfa.addState(state));
    nfa.transitions.push(...nfa1.transitions, ...nfa2.transitions);
    
    nfa.transitions.push(new Transition(s, nfa1.startState, EPSILON));
    nfa.transitions.push(new Transition(s, nfa2.startState, EPSILON));
    nfa.transitions.push(new Transition(nfa1.acceptState, a, EPSILON));
    nfa.transitions.push(new Transition(nfa2.acceptState, a, EPSILON));
    return nfa;
}

function createConcatNFA(nfa1, nfa2) {
    let nfa = new NFA(nfa1.startState, nfa2.acceptState);
    nfa1.states.forEach(state => nfa.addState(state));
    nfa2.states.forEach(state => nfa.addState(state));
    nfa.transitions.push(...nfa1.transitions, ...nfa2.transitions);
    
    nfa.transitions.push(new Transition(nfa1.acceptState, nfa2.startState, EPSILON));
    return nfa;
}

function createStarNFA(nfa1) {
    let s = getNewState();
    let a = getNewState();
    let nfa = new NFA(s, a);
    
    nfa1.states.forEach(state => nfa.addState(state));
    nfa.transitions.push(...nfa1.transitions);
    
    nfa.transitions.push(new Transition(s, nfa1.startState, EPSILON));
    nfa.transitions.push(new Transition(s, a, EPSILON));
    nfa.transitions.push(new Transition(nfa1.acceptState, nfa1.startState, EPSILON));
    nfa.transitions.push(new Transition(nfa1.acceptState, a, EPSILON));
    return nfa;
}

function compilePostfixToNFA(postfix) {
    if (!postfix) return null;
    nfaStateCounter = 0;
    
    let stack = [];
    for (let c of postfix) {
        if (/[a-zA-Z0-9]/.test(c)) {
            stack.push(createSymbolNFA(c));
        } else if (c === '*') {
            if (stack.length < 1) throw new Error("Invalid Regex Syntax (* requires operand)");
            stack.push(createStarNFA(stack.pop()));
        } else if (c === '.') {
            if (stack.length < 2) throw new Error("Invalid Regex Syntax (. requires two operands)");
            let nfa2 = stack.pop();
            let nfa1 = stack.pop();
            stack.push(createConcatNFA(nfa1, nfa2));
        } else if (c === '|') {
            if (stack.length < 2) throw new Error("Invalid Regex Syntax (| requires two operands)");
            let nfa2 = stack.pop();
            let nfa1 = stack.pop();
            stack.push(createUnionNFA(nfa1, nfa2));
        }
    }
    if (stack.length !== 1) throw new Error("Invalid Regex Syntax.");
    return stack.pop();
}


// --- 🔁 Subset Construction (ε-NFA -> DFA) ---

function getEpsilonClosure(stateSet, nfa) {
    let stack = Array.from(stateSet);
    let closure = new Set(stack);
    
    while(stack.length > 0) {
        let curr = stack.pop();
        for (let t of nfa.transitions) {
            if (t.from === curr && t.symbol === EPSILON && !closure.has(t.to)) {
                closure.add(t.to);
                stack.push(t.to);
            }
        }
    }
    return closure;
}

function getMove(stateSet, symbol, nfa) {
    let result = new Set();
    for (let s of stateSet) {
        for (let t of nfa.transitions) {
            if (t.from === s && t.symbol === symbol) {
                result.add(t.to);
            }
        }
    }
    return result;
}

function getAlphabet(nfa) {
    let symbols = new Set();
    for (let t of nfa.transitions) {
        if (t.symbol !== EPSILON) symbols.add(t.symbol);
    }
    return Array.from(symbols).sort();
}

function setToString(set) {
    return Array.from(set).sort().join(',');
}

function convertNFAtoDFA(nfa) {
    let dfa = {
        states: new Set(),
        transitions: [],
        startState: null,
        acceptStates: new Set()
    };
    
    let alphabet = getAlphabet(nfa);
    let startClosure = getEpsilonClosure(new Set([nfa.startState]), nfa);
    
    let dfaStatesMap = new Map(); // string_key -> new_dfa_state_name
    let dfaStateCounter = 0;
    let queue = [];
    
    function createDfaState(set) {
        let name = 'P' + (dfaStateCounter++);
        let key = setToString(set);
        dfaStatesMap.set(key, { name, set });
        dfa.states.add(name);
        
        if (set.has(nfa.acceptState)) {
            dfa.acceptStates.add(name);
        }
        return name;
    }
    
    dfa.startState = createDfaState(startClosure);
    queue.push(startClosure);
    
    while (queue.length > 0) {
        let currentSet = queue.shift();
        let currentName = dfaStatesMap.get(setToString(currentSet)).name;
        
        for (let sym of alphabet) {
            let nextSet = getEpsilonClosure(getMove(currentSet, sym, nfa), nfa);
            if (nextSet.size === 0) continue; // Dead state (omitted for cleaner graph)
            
            let key = setToString(nextSet);
            let targetName;
            
            if (!dfaStatesMap.has(key)) {
                targetName = createDfaState(nextSet);
                queue.push(nextSet);
            } else {
                targetName = dfaStatesMap.get(key).name;
            }
            
            dfa.transitions.push(new Transition(currentName, targetName, sym));
        }
    }
    
    return dfa;
}


// --- 📈 Visualization & UI Controller ---

let cyInstance = null;
let currentNFA = null;
let currentDFA = null;
let activeView = 'nfa'; // or 'dfa'

function renderAutomaton(automaton, type) {
    document.getElementById('loading').classList.add('loading-visible');
    
    let elements = [];
    let acceptSet = type === 'dfa' ? automaton.acceptStates : new Set([automaton.acceptState]);
    
    // Nodes
    automaton.states.forEach(state => {
        let isStart = (state === automaton.startState);
        let isAccept = acceptSet.has(state);
        
        let classes = '';
        if (isStart) classes += 'start-node ';
        if (isAccept) classes += 'accept-node ';
        
        elements.push({ data: { id: state, label: state }, classes: classes.trim() });
    });
    
    // Edges
    automaton.transitions.forEach((t, i) => {
        elements.push({ data: { id: `e${i}`, source: t.from, target: t.to, label: t.symbol }});
    });
    
    if (cyInstance) cyInstance.destroy();
    
    const displayElement = document.getElementById('cy');
    cyInstance = cytoscape({
        container: displayElement,
        elements: elements,
        style: [
            {
                selector: 'node',
                style: {
                    'background-color': '#1f2428', 'border-color': '#8b949e', 'border-width': 2,
                    'label': 'data(label)', 'color': '#c9d1d9', 'text-valign': 'center', 'text-halign': 'center',
                    'font-size': '12px', 'font-family': 'monospace', 'width': 40, 'height': 40
                }
            },
            {
                selector: 'node.start-node',
                style: {
                    'background-color': type === 'dfa' ? 'rgba(46, 160, 67, 0.2)' : 'rgba(88, 166, 255, 0.2)',
                    'border-color': type === 'dfa' ? '#2ea043' : '#58a6ff',
                    'border-width': 3, 'box-shadow': type === 'dfa' ? '0 0 10px #2ea043' : '0 0 10px #58a6ff'
                }
            },
            {
                selector: 'node.accept-node',
                style: {
                    'background-color': 'rgba(188, 140, 255, 0.2)', 'border-color': '#bc8cff',
                    'border-width': 4, 'border-style': 'double'
                }
            },
            {
                selector: 'edge',
                style: {
                    'width': 2, 'line-color': '#484f58', 'target-arrow-color': '#484f58', 'target-arrow-shape': 'triangle',
                    'curve-style': 'bezier', 'control-point-step-size': 40, 'label': 'data(label)',
                    'font-size': '14px', 'color': '#c9d1d9', 'text-background-color': '#161b22',
                    'text-background-opacity': 1, 'text-background-padding': '2px', 'text-margin-y': -10
                }
            },
            {
                selector: 'edge[label="ε"]',
                style: { 'line-style': 'dashed', 'line-dash-pattern': [4, 4], 'color': '#8b949e' }
            }
        ],
        layout: { name: 'breadthfirst', directed: true, padding: 50, spacingFactor: 1.2 },
        userZoomingEnabled: true, userPanningEnabled: true, boxSelectionEnabled: false
    });
    
    setTimeout(() => {
        document.getElementById('loading').classList.remove('loading-visible');
        cyInstance.fit();
    }, 150);
}

document.addEventListener('DOMContentLoaded', () => {
    const regexDisplay = document.getElementById('regex-display');
    let currentRegex = "";
    
    // UI Elements
    const errorMsg = document.getElementById('error-message');
    const statTitle = document.getElementById('details-title');
    const statStates = document.getElementById('stat-states');
    const statTransitions = document.getElementById('stat-transitions');
    const statStart = document.getElementById('stat-start');
    const statAccept = document.getElementById('stat-accept');
    
    function updateDisplay() {
        if (currentRegex.length === 0) {
            regexDisplay.textContent = "Enter your regex...";
            regexDisplay.classList.add('empty');
        } else {
            regexDisplay.textContent = currentRegex;
            regexDisplay.classList.remove('empty');
        }
        hideError();
    }
    
    function showError(msg) {
        errorMsg.textContent = "Error: " + msg;
        errorMsg.classList.add('error-visible');
    }
    function hideError() { errorMsg.classList.remove('error-visible'); }
    
    // Builder logic
    document.querySelectorAll('.key-btn:not(.paren-btn):not(.op-btn)').forEach(btn => {
        btn.addEventListener('click', () => { currentRegex += btn.dataset.val; updateDisplay(); });
    });
    document.querySelectorAll('.op-btn, .paren-btn').forEach(btn => {
        btn.addEventListener('click', () => { currentRegex += btn.dataset.val; updateDisplay(); });
    });
    
    document.getElementById('backspace-btn').addEventListener('click', () => {
        if (currentRegex.length > 0) { currentRegex = currentRegex.slice(0, -1); updateDisplay(); }
    });
    document.getElementById('clear-btn').addEventListener('click', () => { currentRegex = ""; updateDisplay(); });
    
    // Custom symbol logic
    const customSymInput = document.getElementById('custom-sym-input');
    document.getElementById('add-sym-btn').addEventListener('click', () => {
        const val = customSymInput.value.trim();
        if (/^[a-zA-Z0-9]$/.test(val)) {
            currentRegex += val;
            updateDisplay();
            customSymInput.value = '';
        }
    });
    customSymInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') { document.getElementById('add-sym-btn').click(); }
    });
    
    // Conversion Pipeline
    function runConversion() {
        if (!currentRegex) return showError("Please build a regular expression first.");
        hideError();
        
        try {
            console.log("Raw Regex:", currentRegex);
            let postfix = infixToPostfix(currentRegex);
            console.log("Postfix:", postfix);
            
            currentNFA = compilePostfixToNFA(postfix);
            console.log("NFA:", currentNFA);
            
            currentDFA = convertNFAtoDFA(currentNFA);
            console.log("DFA:", currentDFA);
            
            showActiveView();
        } catch (err) {
            console.error(err);
            showError(err.message);
        }
    }
    
    document.getElementById('convert-btn').addEventListener('click', runConversion);
    
    // Tab Toggling
    function showActiveView() {
        if (!currentNFA || !currentDFA) return;
        
        if (activeView === 'nfa') {
            statTitle.textContent = 'ε-NFA Overview';
            statStates.textContent = currentNFA.states.size;
            statTransitions.textContent = currentNFA.transitions.length;
            statStart.textContent = currentNFA.startState;
            statAccept.textContent = currentNFA.acceptState;
            renderAutomaton(currentNFA, 'nfa');
        } else {
            statTitle.textContent = 'DFA Overview';
            statStates.textContent = currentDFA.states.size;
            statTransitions.textContent = currentDFA.transitions.length;
            statStart.textContent = currentDFA.startState;
            statAccept.textContent = Array.from(currentDFA.acceptStates).join(', ') || 'None';
            renderAutomaton(currentDFA, 'dfa');
        }
    }
    
    document.querySelectorAll('.view-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            document.querySelectorAll('.view-tab').forEach(t => t.classList.remove('active'));
            e.target.classList.add('active');
            activeView = e.target.dataset.target;
            if (currentNFA) showActiveView();
        });
    });
    
    // Physical Keyboard support
    document.addEventListener('keydown', (e) => {
        // Prevent typing capturing when inside the custom symbol input
        if (document.activeElement === customSymInput) return;
        
        const allowedKeys = ['a', 'b', 'c', '0', '1', '|', '.', '*', '(', ')'];
        if (allowedKeys.includes(e.key)) {
            currentRegex += e.key; updateDisplay();
            // Optional: highlight buttons
            const btn = document.querySelector(`.key-btn[data-val="${e.key === '.' ? '\\.' : e.key}"]`) || 
                        document.querySelector(`.key-btn[data-val="${e.key}"]`);
            if (btn) { btn.classList.add('active'); setTimeout(()=>btn.classList.remove('active'), 150); }
        } else if (e.key === 'Backspace') {
            document.getElementById('backspace-btn').click();
        } else if (e.key === 'Enter') {
            runConversion();
        }
    });
});