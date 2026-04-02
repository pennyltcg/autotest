const http = require('http');

const hostname = '10.80.1.27';
const port = 7001;
const path = '/gcs-game/v2/getHotGamesFooter?isPlatform=2';

const TOTAL_REQUESTS = 100000;
const CONCURRENT_REQUESTS = 200;

const game1 = 'game_aa_1020';
const game2 = 'game_vgs_vgm_2005';
const game3 = 'game_mas_space_gems_rockblocks';

let count_123 = 0;
let count_12_only = 0;
let count_13_only = 0;
let count_23_only = 0;
let count_1_only = 0;
let count_2_only = 0;
let count_3_only = 0;
let count_none = 0;
let completed = 0;

function safeDivide(numerator, denominator) {
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
        return null;
    }
    return numerator / denominator;
}

function formatPercent(rate) {
    if (rate === null || !Number.isFinite(rate)) return 'N/A';
    return `${(rate * 100).toFixed(2)}%`;
}

function formatDelta(actual, expected) {
    if (actual === null || expected === null) return 'N/A';
    return `${((actual - expected) * 100).toFixed(2)}%`;
}

function makeRequest() {
    return new Promise((resolve) => {
        const options = {
            hostname,
            port,
            path,
            method: 'GET',
            headers: {
                'Accept': 'application/json',
                'Merchant': 'tcgdemov3',
                'Language': 'CN'
            },
            timeout: 10000
        };

        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(body);
                    
                    if (json.value && json.value.list) {
                        const list = json.value.list;
                        let has_g1 = false;
                        let has_g2 = false;
                        let has_g3 = false;
                        
                        for (const game of list) {
                            if (game.gameCode === game1) has_g1 = true;
                            if (game.gameCode === game2) has_g2 = true;
                            if (game.gameCode === game3) has_g3 = true;
                        }
                        
                        if (has_g1 && has_g2 && has_g3) count_123++;
                        else if (has_g1 && has_g2 && !has_g3) count_12_only++;
                        else if (has_g1 && !has_g2 && has_g3) count_13_only++;
                        else if (!has_g1 && has_g2 && has_g3) count_23_only++;
                        else if (has_g1 && !has_g2 && !has_g3) count_1_only++;
                        else if (!has_g1 && has_g2 && !has_g3) count_2_only++;
                        else if (!has_g1 && !has_g2 && has_g3) count_3_only++;
                        else count_none++;
                    }
                } catch (e) {
                }
                completed++;
                resolve();
            });
        });

        req.on('error', () => {
            completed++;
            resolve();
        });
        req.on('timeout', () => {
            req.destroy();
            completed++;
            resolve();
        });
        req.end();
    });
}

async function run() {
    console.log(`開始發送 ${TOTAL_REQUESTS} 次請求...`);
    const startTime = Date.now();
    
    const batches = Math.ceil(TOTAL_REQUESTS / CONCURRENT_REQUESTS);
    
    for (let i = 0; i < batches; i++) {
        const promises = [];
        const remaining = TOTAL_REQUESTS - (i * CONCURRENT_REQUESTS);
        const batchSize = Math.min(CONCURRENT_REQUESTS, remaining);
        
        for (let j = 0; j < batchSize; j++) {
            promises.push(makeRequest());
        }
        
        await Promise.all(promises);
        
        if ((i + 1) % 10 === 0 || i === batches - 1) {
            const progress = ((completed / TOTAL_REQUESTS) * 100).toFixed(1);
            console.log(`進度: ${completed}/${TOTAL_REQUESTS} (${progress}%)`);
        }
    }
    
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    
    const X = count_1_only + count_12_only + count_13_only + count_123;
    const Y_total = count_2_only + count_12_only + count_23_only + count_123;
    const Z_total = count_3_only + count_13_only + count_23_only + count_123;

    const g2WhenNotG1 = count_2_only + count_23_only;
    const notG1Total = count_2_only + count_23_only + count_3_only + count_none;
    const notG1NotG2Total = count_3_only + count_none;

    const xRate = safeDivide(X, TOTAL_REQUESTS);
    const yBaseRate = safeDivide(g2WhenNotG1, notG1Total);
    const y1Formula = (xRate === null || yBaseRate === null) ? null : (1 - xRate) * yBaseRate;
    const y1Actual = safeDivide(count_12_only + count_123, TOTAL_REQUESTS);

    const zBaseRate = safeDivide(count_3_only, notG1NotG2Total);
    const yComparableRate = y1Formula;
    const maxXY = (xRate === null || yComparableRate === null) ? null : Math.max(xRate, yComparableRate);
    const x1Formula = (maxXY === null || zBaseRate === null) ? null : (1 - maxXY) * zBaseRate;
    const x1Actual = safeDivide(count_13_only + count_23_only + count_123, TOTAL_REQUESTS);
    
    let result = '========== 實際統計 ==========\n';
    result += `總請求次數: ${TOTAL_REQUESTS}\n`;
    result += `花費時間: ${elapsed} 秒\n`;
    result += `\n第一款 ${game1} 出現次數: ${X} (${formatPercent(safeDivide(X, TOTAL_REQUESTS))})\n`;
    result += `第二款 ${game2} 出現次數: ${Y_total} (${formatPercent(safeDivide(Y_total, TOTAL_REQUESTS))})\n`;
    result += `第三款 ${game3} 出現次數: ${Z_total} (${formatPercent(safeDivide(Z_total, TOTAL_REQUESTS))})\n`;
    result += `\n三款皆出現: ${count_123} (${formatPercent(safeDivide(count_123, TOTAL_REQUESTS))})\n`;
    result += `只有 1+2: ${count_12_only} (${formatPercent(safeDivide(count_12_only, TOTAL_REQUESTS))})\n`;
    result += `只有 1+3: ${count_13_only} (${formatPercent(safeDivide(count_13_only, TOTAL_REQUESTS))})\n`;
    result += `只有 2+3: ${count_23_only} (${formatPercent(safeDivide(count_23_only, TOTAL_REQUESTS))})\n`;
    result += `只有第一款: ${count_1_only} (${formatPercent(safeDivide(count_1_only, TOTAL_REQUESTS))})\n`;
    result += `只有第二款: ${count_2_only} (${formatPercent(safeDivide(count_2_only, TOTAL_REQUESTS))})\n`;
    result += `只有第三款: ${count_3_only} (${formatPercent(safeDivide(count_3_only, TOTAL_REQUESTS))})\n`;
    result += `三款都沒有: ${count_none} (${formatPercent(safeDivide(count_none, TOTAL_REQUESTS))})\n`;
    
    result += '\n========== 公式計算結果 ==========\n';
    result += `\n第一款遊戲出現概率 X%: ${formatPercent(xRate)}\n`;
    result += `第二款遊戲基本出現概率 Y% (第一款未出現時): ${formatPercent(yBaseRate)}\n`;
    result += `  計算: (count_2_only + count_23_only) / (!G1總數) = (${g2WhenNotG1}) / (${notG1Total})\n`;
    result += `\n若第一款判斷為「已出現」，第二款最終概率 Y1 = (1 - X%) * Y%\n`;
    result += `  公式代入: (1 - ${formatPercent(xRate)}) * ${formatPercent(yBaseRate)}\n`;
    result += `  理論值 Y1: ${formatPercent(y1Formula)}\n`;
    result += `  實際值 Y1 (無條件 P(G1 && G2)): ${formatPercent(y1Actual)}\n`;
    result += `  差異: ${formatDelta(y1Actual, y1Formula)}\n`;

    result += `\n第三款遊戲基本出現概率 Z% (第一、二款皆未出現時): ${formatPercent(zBaseRate)}\n`;
    result += `  計算: count_3_only / (!G1&&!G2總數) = (${count_3_only}) / (${notG1NotG2Total})\n`;
    result += `\n若第一或二款任一判斷為「已出現」，第三款最終概率 X1 = (1 - max(X%, Y%)) * Z%\n`;
    result += `  比較用 Y%(同量綱): ${formatPercent(yComparableRate)}\n`;
    result += `  max(X%, Y%): ${formatPercent(maxXY)}\n`;
    result += `  公式代入: (1 - ${formatPercent(maxXY)}) * ${formatPercent(zBaseRate)}\n`;
    result += `  理論值 X1: ${formatPercent(x1Formula)}\n`;
    result += `  實際值 X1 (無條件 P((G1 || G2) && G3)): ${formatPercent(x1Actual)}\n`;
    result += `  差異: ${formatDelta(x1Actual, x1Formula)}\n`;
    
    console.log(result);
    
    const fs = require('fs');
    const now = new Date();
    const timestamp = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0')
    ].join('') + '-' + [
        String(now.getHours()).padStart(2, '0'),
        String(now.getMinutes()).padStart(2, '0'),
        String(now.getSeconds()).padStart(2, '0')
    ].join('');
    const timestampedFilename = `results-${timestamp}.txt`;

    fs.writeFileSync('results.txt', result);
    fs.writeFileSync(timestampedFilename, result);
    console.log(`\n結果已保存至 results.txt 與 ${timestampedFilename}`);
}

run().catch(console.error);
