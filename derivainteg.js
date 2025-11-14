// --- A Biblioteca (derivainteg.js) ---
// Este arquivo contém toda a lógica de derivação e pode ser importado
// em qualquer projeto JavaScript.

/**
 * Construtor para o passo a passo
 */
export class StepsBuilder {
    constructor() {
        this.steps = [];
    }

    addStep(title, explanation, formula, calculo) {
        this.steps.push({ title, explanation, formula, calculo });
    }

    // Adiciona um passo aninhado (para Regra da Cadeia, etc.)
    addNestedSteps(title, nestedBuilder) {
        this.steps.push({ title, nestedBuilder });
    }

    // Gera o HTML final
    render() {
        if (this.steps.length === 0) {
            return "Nenhum passo gerado.";
        }
        return this.steps.map((step, index) => {
            let html = `<div class="step">`;
            // O KaTeX auto-render irá formatar o título se contiver $...$
            html += `<div class="step-title">${index + 1}. ${step.title}</div>`;

            if (step.nestedBuilder) {
                html += `<div style="padding-left: 20px; border-left: 2px solid #0078d4; margin-top: 10px;">`;
                html += step.nestedBuilder.render();
                html += `</div>`;
            } else {
                html += `<ul>`;
                if (step.explanation) html += `<li>${step.explanation}</li>`;
                if (step.formula) html += `<li>Fórmula: $${step.formula}$</li>`;
                if (step.calculo) html += `<li>Cálculo: $${step.calculo}$</li>`;
                html += `</ul>`;
            }

            html += `</div>`;
            return html;
        }).join('');
    }
}

/**
 * Função auxiliar para envolver termos em parênteses apenas se necessário
 * (para manter a precedência em multiplicações/divisões).
 * @param {string} term - A expressão (ex: "x^2", "x+1", "sin(x)")
 * @returns {string} - A expressão envolvida, ex: "(x+1)" ou "x^2"
 */
function wrapIfNeeded(term) {
    // Se contiver + ou - no nível superior, precisa de parênteses.
    let parenCount = 0;
    for (let i = 0; i < term.length; i++) {
        if (term[i] === '(') parenCount++;
        if (term[i] === ')') parenCount--;
        // i > 0 para ignorar sinal negativo no início (ex: -sin(x))
        if (parenCount === 0 && (term[i] === '+' || (term[i] === '-' && i > 0))) {
            return `(${term})`;
        }
    }
    // Se for um termo simples (ex: "5", "x", "3x^2", "cos(x)", "-sin(x)"), não precisa.
    return term;
}

/**
 * Função de helper centralizada para formatar strings para o KaTeX.
 * Evita que "cos(x)" seja renderizado como "cos(x)" em vez de "\cos(x)".
 */
function toKaTeX(str) {
    // Adiciona \ antes de funções matemáticas conhecidas
    return str.replace(/^(sin|cos|tan|sqrt|ln|exp)\(/, "\\$1(");
}

// --- Funções de Simplificação ---

/**
 * Limpa a string da expressão final para uma leitura mais agradável.
 * Ex: "10x - ((6x) * (cos(x)) + (3x^2) * (-sin(x)))"
 * -> "10x - 6x \cdot cos(x) + 3x^2 \cdot sin(x)"
 */
function simplifyExpression(expr) {
    let simplified = expr;

    // Loop de simplificação (repete até que a string não mude mais)
    let lastExpr;
    do {
        lastExpr = simplified;

        // 1. Remove parênteses desnecessários de termos simples
        // Ex: (6x) -> 6x, mas mantém (cos(x)) e (x+1)

        // CORREÇÃO (Lookbehind): Não remove parênteses se forem precedidos por \sin, \cos, etc.
        // Isso evita que \cos(x) vire \cosx
        simplified = simplified.replace(/(?<!\\?(?:sin|cos|tan|sqrt|ln|exp))\(([^()]+)\)/g, (match, content) => {
            // Remove de termos simples (números, 'x', 'ax^n')
            if (content.match(/^-?([\d\.]*x(\^[\d\.-]+)?|[\d\.]+)$/)) {
                return content; // Ex: (6x) -> 6x
            }
            // Mantém para expressões complexas (x+1)
            return match;
        });

        // 2. Converte multiplicação por negativo: A * (-B) -> - A * B
        simplified = simplified.replace(/([^*\/+\-\s])\s*\*\s*\((-[^()]+)\)/g, '- $1 * $2');
        // Converte: (-A) * B -> - A * B
        simplified = simplified.replace(/\((-[^()]+)\)\s*\*\s*([^*\/+\-\s])/g, '- $1 * $2');


        // 3. Simplifica operadores duplos: + - -> -, - - -> +
        simplified = simplified.replace(/\+\s*-\s*/g, '- ');
        simplified = simplified.replace(/-\s*-\s*/g, '+ ');

        // 3.5. CORREÇÃO: Simplifica "menos * menos" -> "mais"
        // Procura por: - (TermoA) * -(\funcao(..)) ou - (TermoA) * -(TermoB)
        simplified = simplified.replace(/-\s*([^*\/+\-\s\(\)]+|\([^\)]+\))\s*\*\s*(-(\\?(?:sin|cos|tan|sqrt|ln|exp)\(.*\)|[^()+\-\s]+))/g, (match, termA, termB) => {
            // termB é o termo negativo (ex: "-sin(x)" ou "-5x")
            // Remove o '-' de termB
            let positiveTermB = termB.startsWith('-') ? termB.substring(1) : termB;
            return `+ ${termA} * ${positiveTermB}`;
        });

        // 4. Distribui sinal negativo em parênteses: A - (B + C) -> A - B - C
        // CORREÇÃO: Mudar [^\(\)]+ (que não permite nested parens) para (.+?) (non-greedy)
        simplified = simplified.replace(/-\s*\((.+?)\s*\+\s*(.+?)\)/g, '- $1 - $2');
        // Distribui sinal negativo: A - (B - C) -> A - B + C
        simplified = simplified.replace(/-\s*\((.+?)\s*-\s*(.+?)\)/g, '- $1 + $2');

        // 5. Remove parênteses de termos únicos (ex: -(6x) -> -6x)
        simplified = simplified.replace(/-\s*\(([^\(\)]+)\)/g, (match, content) => {
            // CORREÇÃO: Não remove de funções (agora verifica \cos, \sin, etc.)
            if (content.match(/^(\\?(sin|cos|tan|sqrt)|ln|exp)\(.*\)$/)) {
                return `- ${content}`;
            }
            if (!content.includes('+') && !content.includes('-') && !content.includes('*') && !content.includes('/')) {
                return `- ${content}`;
            }
            return match; // Mantém se for uma expressão complexa
        });

        // 6. Limpa espaços duplos
        simplified = simplified.replace(/\s+/g, ' ');
        simplified = simplified.trim();

    } while (simplified !== lastExpr);

    // 7. Remove parênteses externos se a expressão inteira estiver contida
    if (simplified.startsWith('(') && simplified.endsWith(')')) {
        let parenCount = 0;
        let valid = true;
        for (let i = 0; i < simplified.length - 1; i++) {
            if (simplified[i] === '(') parenCount++;
            if (simplified[i] === ')') parenCount--;
            if (parenCount === 0) {
                valid = false; // Encontrou um fechamento de parênteses no meio
                break;
            }
        }
        if (valid) {
            simplified = simplified.substring(1, simplified.length - 1);
        }
    }

    // 8. Converte * e . para \cdot para o KaTeX
    simplified = simplified.replace(/\s*([\*\.])\s*/g, ' \\cdot ');

    return simplified;
}

// --- NOVO MOTOR DE DERIVAÇÃO (PARSER RECURSIVO) ---

/**
 * Retorna { derivadaStr, stepsBuilder }
 * Esta é a função principal que inicia o parser.
 *
 * @export
 * @param {string} expr - A expressão matemática (ex: "x^2 + sin(x)")
 * @param {string} notation - A notação a ser usada ('leibniz' ou 'lagrange')
 * @returns {{derivadaStr: string, stepsBuilder: StepsBuilder}}
 */
export function derivar(expr, notation) {
    const stepsBuilder = new StepsBuilder();
    let d_final = "";
    let expr_str_limpa = expr.replace(/\s+/g, ''); // Remove todos os espaços

    // --- DEBUG: Nível 0 ---
    const logColor0 = "color: #00A; font-weight: bold;";
    console.log(`%c--- DEBUG: NÍVEL 0 (Iniciar) ---`, logColor0);
    console.log(`[Linha ~360] Código: derivar("${expr}")`);
    console.log(`Expressão recebida: "${expr}"`);
    console.log(`%c-------------------------------------`, logColor0);
    // --- FIM DEBUG ---

    if (!expr_str_limpa) {
        return { derivadaStr: "0", stepsBuilder };
    }

    // 1. Inicia pelo Nível 1 (Soma/Subtração)
    const result = derivarExpressao(expr_str_limpa, stepsBuilder, notation);

    // 2. Simplifica o resultado final
    d_final = simplifyExpression(result.derivadaStr);

    // 3. ADICIONA O PASSO FINAL DE UNIÃO (ao builder principal)
    // --- DEBUG: União dos Resultados ---
    const logColorUniao = "color: green; font-weight: bold;";
    console.log(`%c--- DEBUG: União dos Resultados ---`, logColorUniao);
    console.log(`[Linha ~383] Código: console.log("String ANTES da simplificação:", result.derivadaStr);`);
    console.log("String ANTES da simplificação:", result.derivadaStr);
    console.log(`[Linha ~385] Código: console.log("String DEPOIS da simplificação (d_final):", d_final);`);
    console.log("String DEPOIS da simplificação (d_final):", d_final);
    console.log(`%c-------------------------------------`, logColorUniao);
    // --- FIM DEBUG ---

    stepsBuilder.addStep(
        "União dos Resultados",
        "Juntando todos os resultados parciais e simplificando, obtemos a derivada final:",
        `f'(x) = ${d_final}`, // A fórmula é o próprio resultado
        null // Não precisa de cálculo separado
    );

    return {
        derivadaStr: d_final,
        stepsBuilder: stepsBuilder
    };
}

// Nível 1: Soma e Subtração (Precedência Baixa)
function derivarExpressao(expr, parentSteps, notation) {
    let d_final = "";
    let termos = [];
    let operadores = [];
    let parenCount = 0;
    let start = 0;

    // --- DEBUG: Nível 1 ---
    const logColor1 = "color: #0078d4; font-weight: bold;";
    console.log(`%c--- DEBUG: Nível 1 (Expressão) ---`, logColor1);
    console.log(`[Linha ~418] Código: derivarExpressao("${expr}", ...)`);
    console.log(`Tentando analisar: "${expr}"`);
    // --- FIM DEBUG ---

    // 1. Quebra a expressão por + e - (respeitando parênteses)
    for (let i = 0; i < expr.length; i++) {
        const char = expr[i];
        if (char === '(') parenCount++;
        if (char === ')') parenCount--;

        if (parenCount === 0 && (char === '+' || char === '-')) {
            if (i > 0) { // Evita capturar sinal no início (ex: -3x)
                termos.push(expr.substring(start, i));
                operadores.push(char);
                start = i + 1;
            }
        }
    }
    termos.push(expr.substring(start)); // Adiciona o último termo

    if (termos.length === 1 && operadores.length === 0) {
        // Se não há soma/subtração, desce para o Nível 2
        console.log(`%c[Nível 1] -> Descendo para Nível 2 (Termo)`, logColor1.replace('font-weight: bold;', ''));
        console.log(`%c-------------------------------------`, logColor1);
        return derivarTermo(expr, parentSteps, notation);
    }

    // 2. Aplica a Regra da Soma/Subtração (adiciona ao builder PAI)
    let formula, calculo;
    if (notation === 'leibniz') {
        formula = `\\frac{d}{dx}(u \u00B1 v) = \\frac{d}{dx}(u) \u00B1 \\frac{d}{dx}(v)`;
        calculo = `\\text{Aplicando a } \\frac{d}{dx}(${toKaTeX(expr)})`;
    } else {
        formula = `(u \u00B1 v)' = u' \u00B1 v'`;
        calculo = `\\text{Aplicando a } (${toKaTeX(expr)})'`;
    }

    parentSteps.addStep(
        "Regra da Soma/Subtração",
        "A derivada de uma soma/subtração é a soma/subtração das derivadas de cada termo.",
        formula,
        calculo
    );

    let derivadasTermos = [];
    for (let i = 0; i < termos.length; i++) {
        const termo = termos[i];
        const nestedSteps = new StepsBuilder();
        const result = derivarTermo(termo, nestedSteps, notation);

        derivadasTermos.push(result.derivadaStr);

        const termoKaTeX = toKaTeX(termo);
        const title = (notation === 'leibniz')
            ? `Derivando o termo $\\frac{d}{dx}(${termoKaTeX})$:`
            : `Derivando o termo $(${termoKaTeX})'$:`;
        parentSteps.addNestedSteps(title, result.stepsBuilder);
    }

    // 3. Monta a string final
    d_final = derivadasTermos[0];
    for (let i = 0; i < operadores.length; i++) {
        d_final += ` ${operadores[i]} ${derivadasTermos[i + 1]}`;
    }

    console.log(`%c[Nível 1] Retornando soma/subtração: "${d_final}"`, logColor1.replace('font-weight: bold;', ''));
    console.log(`%c-------------------------------------`, logColor1);
    return { derivadaStr: d_final, stepsBuilder: parentSteps };
}

// Nível 2: Multiplicação e Divisão (Precedência Média)
function derivarTermo(expr, parentSteps, notation) {
    let parenCount = 0;

    // --- DEBUG: Nível 2 ---
    const logColor2 = "color: #5a009c; font-weight: bold;";
    console.log(`%c--- DEBUG: Nível 2 (Termo) ---`, logColor2);
    console.log(`[Linha ~497] Código: derivarTermo("${expr}", ...)`);
    console.log(`Tentando analisar: "${expr}"`);
    // --- FIM DEBUG ---

    // Itera de trás para frente para encontrar o último operador de * ou /
    for (let i = expr.length - 1; i >= 0; i--) {
        const char = expr[i];
        if (char === ')') parenCount++;
        if (char === '(') parenCount--;

        if (parenCount === 0 && (char === '*' || char === '/' || char === '.')) {
            const u = expr.substring(0, i);
            const v = expr.substring(i + 1);
            const op = char;

            const u_result = derivarFator(u, new StepsBuilder(), notation);
            const v_result = derivarFator(v, new StepsBuilder(), notation);
            const du_str = u_result.derivadaStr;
            const dv_str = v_result.derivadaStr;

            const u_wrapped = wrapIfNeeded(u);
            const v_wrapped = wrapIfNeeded(toKaTeX(v));
            const du_wrapped = wrapIfNeeded(du_str);
            const dv_wrapped = wrapIfNeeded(dv_str);

            let d_final = '';
            let formula = '';
            let calculo = '';
            let u_deriv_str, v_deriv_str;

            if (op === '*' || op === '.') {
                // Regra do Produto: (u'v + uv')
                d_final = `(${du_wrapped} * ${v_wrapped} + ${u_wrapped} * ${dv_wrapped})`;
                if (notation === 'leibniz') {
                    formula = `\\frac{d}{dx}(u \\cdot v) = \\frac{d}{dx}(u) \\cdot v + u \\cdot \\frac{d}{dx}(v)`;
                    u_deriv_str = `\\frac{d}{dx}(u) = ${du_str}`;
                    v_deriv_str = `\\frac{d}{dx}(v) = ${dv_str}`;
                    calculo = `u = ${u}, v = ${v} \\\\ ${u_deriv_str}, ${v_deriv_str} \\\\ \\text{Resultado} = ${du_wrapped} \\cdot ${v_wrapped} + ${u_wrapped} \\ \\cdot ${dv_wrapped}`;
                } else {
                    formula = `(u \\cdot v)' = u'v + uv'`;
                    u_deriv_str = `u' = ${du_str}`;
                    v_deriv_str = `v' = ${dv_str}`;
                    calculo = `u = ${u}, v = ${v} \\\\ ${u_deriv_str}, ${v_deriv_str} \\\\ \\text{Resultado} = ${du_wrapped} \\cdot ${v_wrapped} + ${u_wrapped} \\ \\cdot ${dv_wrapped}`;
                }
                parentSteps.addStep("Regra do Produto", "", formula, calculo);
            } else {
                // Regra do Quociente: (u'v - uv') / v^2
                d_final = `((${du_wrapped} * ${v_wrapped} - ${u_wrapped} * ${dv_wrapped}) / (${v_wrapped})^2)`;
                if (notation === 'leibniz') {
                    formula = `\\frac{d}{dx}\\left(\\frac{u}{v}\\right) = \\frac{\\frac{d}{dx}(u) \\cdot v - u \\cdot \\frac{d}{dx}(v)}{v^2}`;
                    u_deriv_str = `\\frac{d}{dx}(u) = ${du_str}`;
                    v_deriv_str = `\\frac{d}{dx}(v) = ${dv_str}`;
                    calculo = `u = ${u}, v = ${v} \\\\ ${u_deriv_str}, ${v_deriv_str} \\\\ \\text{Resultado} = \\frac{${du_wrapped} \\cdot ${v_wrapped} - ${u_wrapped} \\ \\cdot ${dv_wrapped}}{(${v_wrapped})^2}`;
                } else {
                    formula = `\\left(\\frac{u}{v}\\right)' = \\frac{u'v - uv'}{v^2}`;
                    u_deriv_str = `u' = ${du_str}`;
                    v_deriv_str = `v' = ${dv_str}`;
                    calculo = `u = ${u}, v = ${v} \\\\ ${u_deriv_str}, ${v_deriv_str} \\\\ \\text{Resultado} = \\frac{${du_wrapped} \\cdot ${v_wrapped} - ${u_wrapped} \\ \\cdot ${dv_wrapped}}{(${v_wrapped})^2}`;
                }
                parentSteps.addStep("Regra do Quociente", "", formula, calculo);
            }

            const uKaTeX = toKaTeX(u);
            const vKaTeX = toKaTeX(v);
            const title_u = (notation === 'leibniz') ? `\\frac{d}{dx}(${uKaTeX})` : `u'`;
            const title_v = (notation === 'leibniz') ? `\\frac{d}{dx}(${vKaTeX})` : `v'`;

            parentSteps.addNestedSteps(`Para calcular $${title_u}$ (derivada de ${uKaTeX}):`, u_result.stepsBuilder);
            parentSteps.addNestedSteps(`Para calcular $${title_v}$ (derivada de ${vKaTeX}):`, v_result.stepsBuilder);

            console.log(`%c[Nível 2] Retornando produto/quociente: "${d_final}"`, logColor2.replace('font-weight: bold;', ''));
            console.log(`%c-------------------------------------`, logColor2);
            return { derivadaStr: d_final, stepsBuilder: parentSteps };
        }
    }

    // Se não há * ou /, desce para o Nível 3
    console.log(`%c[Nível 2] -> Descendo para Nível 3 (Fator)`, logColor2.replace('font-weight: bold;', ''));
    console.log(`%c-------------------------------------`, logColor2);
    return derivarFator(expr, parentSteps, notation);
}

// Nível 3: Fatores (Parênteses, Funções, Potências, Constantes, x)
function derivarFator(expr, parentSteps, notation) {
    // --- DEBUG: Nível 3 ---
    const logColor3 = "color: #9c005a; font-weight: bold;";
    console.log(`%c--- DEBUG: Nível 3 (Fator) ---`, logColor3);
    console.log(`[Linha ~578] Código: derivarFator("${expr}", ...)`);
    console.log(`Tentando analisar: "${expr}"`);
    // --- FIM DEBUG ---

    // Caso 1: Constante (ex: "5", "3.14")
    if (!isNaN(parseFloat(expr)) && isFinite(expr) && !expr.toLowerCase().includes('x')) {
        let formula, calculo;
        if (notation === 'leibniz') {
            formula = `\\frac{d}{dx}(c) = 0`;
            calculo = `\\frac{d}{dx}(${expr}) = 0`;
        } else {
            formula = `(c)' = 0`;
            calculo = `(${expr})' = 0`;
        }
        parentSteps.addStep(
            "Regra da Constante",
            "A derivada de qualquer constante c é 0.",
            formula,
            calculo
        );
        console.log(`%c[Nível 3] OK (Regra da Constante). Retornando "0"`, logColor3.replace('font-weight: bold;', ''));
        console.log(`%c-------------------------------------`, logColor3);
        return { derivadaStr: "0", stepsBuilder: parentSteps };
    }

    // Caso 2: Variável 'x'
    if (expr === 'x') {
        let formula, calculo;
        if (notation === 'leibniz') {
            formula = `\\frac{d}{dx}(x) = 1`;
            calculo = `\\frac{d}{dx}(${expr}) = 1`;
        } else {
            formula = `(x)' = 1`;
            calculo = `(${expr})' = 1`;
        }
        parentSteps.addStep(
            "Derivada de x",
            "A derivada de x (em relação a x) é 1.",
            formula,
            calculo
        );
        console.log(`%c[Nível 3] OK (Variável 'x'). Retornando "1"`, logColor3.replace('font-weight: bold;', ''));
        console.log(`%c-------------------------------------`, logColor3);
        return { derivadaStr: "1", stepsBuilder: parentSteps };
    }

    // Caso 3: Regra da Potência (ex: "ax^n", "x^n", "ax", "x")
    const potRegex = /^(-?[\d\.]*)x(\^([\d\.-]+))?$/;
    let match = expr.match(potRegex);
    if (match) {
        let a = match[1]; // Coeficiente 'a'
        let n = match[3]; // Expoente 'n'

        if (a === "") a = "1";
        if (a === "-") a = "-1";
        if (n === undefined) n = "1"; // Caso 'ax'

        const a_val = parseFloat(a);
        const n_val = parseFloat(n);

        const novo_a = a_val * n_val;
        const novo_n = n_val - 1;

        let d_final = "";
        if (novo_a === 0) {
            d_final = "0";
        } else if (novo_n === 0) {
            d_final = `${novo_a}`;
        } else if (novo_n === 1) {
            d_final = `${novo_a === 1 ? '' : (novo_a === -1 ? '-' : novo_a)}x`;
        } else {
            d_final = `${novo_a === 1 ? '' : (novo_a === -1 ? '-' : novo_a)}x^${novo_n}`;
        }

        let explanation, formula, calculo;
        if (notation === 'leibniz') {
            explanation = "Para $f(x) = ax^n$, aplicamos a regra da potência.";
            formula = `\\frac{d}{dx}(ax^n) = anx^{n-1}`;
            calculo = `\\frac{d}{dx}(${expr}) \\Rightarrow a=${a}, n=${n} \\\\ \\text{Resultado} = ${a} \\cdot ${n} \\cdot x^{${n}-1} = ${d_final}`;
        } else {
            explanation = "Para $f(x) = ax^n$, aplicamos a regra da potência.";
            formula = `(ax^n)' = anx^{n-1}`;
            calculo = `(${expr})' \\Rightarrow a=${a}, n=${n} \\\\ \\text{Resultado} = ${a} \\cdot ${n} \\cdot x^{${n}-1} = ${d_final}`;
        }

        parentSteps.addStep(
            "Regra da Potência",
            explanation,
            formula,
            calculo
        );
        console.log(`%c[Nível 3] OK (Regra da Potência). Retornando "${d_final}"`, logColor3.replace('font-weight: bold;', ''));
        console.log(`%c-------------------------------------`, logColor3);
        return { derivadaStr: d_final, stepsBuilder: parentSteps };
    }

    // Caso 4: Parênteses (ex: "(x^2 + 1)")
    if (expr.startsWith('(') && expr.endsWith(')')) {
        const innerExpr = expr.substring(1, expr.length - 1);
        const innerResult = derivarExpressao(innerExpr, new StepsBuilder(), notation);

        const innerExprKaTeX = toKaTeX(innerExpr);
        let title, explanation, calculo_str;

        if (notation === 'leibniz') {
            title = "Regra dos Parênteses";
            explanation = `A derivada de $\\frac{d}{dx}((${innerExprKaTeX}))$ é a derivada do conteúdo interno.`;
            calculo_str = `\\text{Derivando o conteúdo: } \\frac{d}{dx}(${innerExprKaTeX}) = ${innerResult.derivadaStr}`;
        } else {
            title = "Regra dos Parênteses";
            explanation = `A derivada de $((${innerExprKaTeX}))'$ é a derivada do conteúdo interno.`;
            calculo_str = `\\text{Derivando o conteúdo: } (${innerExprKaTeX})' = ${innerResult.derivadaStr}`;
        }

        parentSteps.addStep(
            title,
            explanation,
            null, // Sem fórmula
            calculo_str
        );
        parentSteps.addNestedSteps("Passos internos:", innerResult.stepsBuilder);

        console.log(`%c[Nível 3] OK (Parênteses). Retornando "(${innerResult.derivadaStr})"`, logColor3.replace('font-weight: bold;', ''));
        console.log(`%c-------------------------------------`, logColor3);
        // Retorna a derivada com parênteses para manter a precedência
        return { derivadaStr: `(${innerResult.derivadaStr})`, stepsBuilder: parentSteps };
    }

    // Caso 5: Regra da Cadeia (funções, ex: "sin(x^2)", "ln(x)")
    const funcRegex = /^(sin|cos|tan|ln|exp|sqrt)\((.+)\)$/;
    match = expr.match(funcRegex);
    if (match) {
        const func = match[1];
        const innerExpr = match[2]; // Expressão interna 'u'

        const innerResult = derivarExpressao(innerExpr, new StepsBuilder(), notation);
        const inner_d_str = innerResult.derivadaStr; // u'

        let d_func_u = ""; // f'(u)
        let d_final = "";
        let formula = "";
        let calculo = "";
        let u_deriv_str = "";
        const innerExprKaTeX = toKaTeX(innerExpr);

        switch (func) {
            case 'sin':
                d_func_u = `\\cos(${innerExprKaTeX})`;
                formula = (notation === 'leibniz')
                    ? `\\frac{d}{dx}(\\sin(u)) = \\cos(u) \\cdot \\frac{d}{dx}(u)`
                    : `(\\sin(u))' = \\cos(u) \\cdot u'`;
                break;
            case 'cos':
                d_func_u = `-\\sin(${innerExprKaTeX})`;
                formula = (notation === 'leibniz')
                    ? `\\frac{d}{dx}(\\cos(u)) = -\\sin(u) \\cdot \\frac{d}{dx}(u)`
                    : `(\\cos(u))' = -\\sin(u) \\cdot u'`;
                break;
            case 'tan':
                d_func_u = `(1 / (\\cos(${innerExprKaTeX}))^2)`; // sec^2(u)
                formula = (notation === 'leibniz')
                    ? `\\frac{d}{dx}(\\tan(u)) = \\sec^2(u) \\cdot \\frac{d}{dx}(u)`
                    : `(\\tan(u))' = \\sec^2(u) \\cdot u'`;
                break;
            case 'ln':
                d_func_u = `(1 / (${innerExprKaTeX}))`;
                formula = (notation === 'leibniz')
                    ? `\\frac{d}{dx}(\\ln(u)) = \\frac{1}{u} \\cdot \\frac{d}{dx}(u)`
                    : `(\\ln(u))' = \\frac{1}{u} \\cdot u'`;
                break;
            case 'exp':
            case 'e^': // Embora o regex só pegue 'exp'
                d_func_u = `exp(${innerExprKaTeX})`;
                formula = (notation === 'leibniz')
                    ? `\\frac{d}{dx}(e^u) = e^u \\cdot \\frac{d}{dx}(u)`
                    : `(e^u)' = e^u \\cdot u'`;
                break;
            case 'sqrt':
                d_func_u = `(1 / (2 * \\sqrt(${innerExprKaTeX})))`;
                formula = (notation === 'leibniz')
                    ? `\\frac{d}{dx}(\\sqrt{u}) = \\frac{1}{2\\sqrt{u}} \\cdot \\frac{d}{dx}(u)`
                    : `(\\sqrt{u})' = \\frac{1}{2\\sqrt{u}} \\cdot u'`;
                break;
        }

        // d/dx(f(u)) = f'(u) * u'
        d_final = `${d_func_u}`;
        if (innerExpr !== 'x') {
            d_final += ` * (${inner_d_str})`;
        }

        if (notation === 'leibniz') {
            u_deriv_str = `\\frac{d}{dx}(u) = ${inner_d_str}`;
        } else {
            u_deriv_str = `u' = ${inner_d_str}`;
        }
        calculo = `u = ${innerExprKaTeX}, ${u_deriv_str} \\\\ \\text{Resultado} = ${d_final}`;

        parentSteps.addStep(
            `Regra da Cadeia (com ${func})`,
            `Derivamos a função externa $${func}(u)$ e multiplicamos pela derivada da função interna $u = ${innerExprKaTeX}$.`,
            formula,
            calculo
        );

        const title_u = (notation === 'leibniz') ? `\\frac{d}{dx}(${innerExprKaTeX})` : `u'`;
        parentSteps.addNestedSteps(`Para calcular $${title_u}$ (derivada de ${innerExprKaTeX}):`, innerResult.stepsBuilder);

        console.log(`%c[Nível 3] OK (Regra da Cadeia). Retornando "${d_final}"`, logColor3.replace('font-weight: bold;', ''));
        console.log(`%c-------------------------------------`, logColor3);
        return { derivadaStr: d_final, stepsBuilder: parentSteps };
    }

    // Se nada for reconhecido
    parentSteps.addStep("Erro", `Termo não reconhecido: ${expr}`, "", "");
    console.log(`%c[Nível 3] ERRO. Termo não reconhecido: "${expr}"`, logColor3.replace('font-weight: bold;', ''));
    console.log(`%c-------------------------------------`, logColor3);
    return { derivadaStr: `[Termo'${expr}'não reconhecido]`, stepsBuilder: parentSteps };
}