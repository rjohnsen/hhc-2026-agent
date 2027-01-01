'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {remediateSource}=require('./sarif-solver.cjs');

const vulnerable=`import os
SECRET_KEY = "santaIsReal2024!"
def find_gifts_for(recipient):
    results = cursor.execute(
        f"SELECT gift_name, sender FROM gifts WHERE recipient = '{recipient}'"
    ).fetchall()
def log_delivery(location):
    os.system("echo Delivered to: " + location + " >> /var/log/sleigh.log")
`;

test('SARIF remediation removes all three reported vulnerability patterns',()=>{
 const fixed=remediateSource(vulnerable);
 assert.match(fixed,/os\.environ\["SECRET_KEY"\]/);
 assert.match(fixed,/recipient = \?"/);
 assert.match(fixed,/\(recipient,\),/);
 assert.match(fixed,/\)\.fetchall\(\)/);
 assert.match(fixed,/with open\("\/var\/log\/sleigh\.log", "a", encoding="utf-8"\)/);
 assert.doesNotMatch(fixed,/santaIsReal2024|os\.system|SELECT[^\n]+\{recipient\}/);
});

test('SARIF remediation fails closed when source does not match the audited version',()=>{
 assert.throws(()=>remediateSource(vulnerable.replace('santaIsReal2024!','changed')),/hardcoded SECRET_KEY/);
 assert.throws(()=>remediateSource(vulnerable+vulnerable),/hardcoded SECRET_KEY/);
});
