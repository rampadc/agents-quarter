#!/bin/sh
# Every gate in one command. Prints one line per gate, and the log of any that fail.
cd "$(dirname "$0")/.." || exit 1
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT

lint() { npx --no-install eslint .; }
types() { npx --no-install tsc --noEmit; }
boundaries() { npx --no-install depcruise --config .dependency-cruiser.js src server integrations; }
tests() { npm test --silent; }
dependencies() { npm audit --audit-level=high; }
browser() {
  npx --no-install vite build || return 1
  npx --no-install tsx scripts/verify-tower.ts & tower=$!
  npx --no-install tsx scripts/verify-desk.ts & desk=$!
  npx --no-install tsx scripts/verify-guide.ts & guide=$!
  npx --no-install tsx scripts/verify-night.ts & night=$!
  npx --no-install tsx scripts/verify-resilience.ts & resilience=$!
  npx --no-install tsx scripts/verify-visitors.ts; visitors=$?
  wait $tower; tower=$?
  wait $guide; guide=$?
  wait $night; night=$?
  wait $resilience; resilience=$?
  wait $desk && [ $tower = 0 ] && [ $guide = 0 ] && [ $night = 0 ] && [ $resilience = 0 ] && [ $visitors = 0 ]
}
# The excluded rule flags `FAIL ${name}` in our own check scripts.
security() {
  semgrep scan --quiet --error --metrics=off --config p/default --config p/gitleaks \
    --exclude package-lock.json --exclude-rule javascript.lang.security.audit.unsafe-formatstring.unsafe-formatstring .
}

gates="lint types boundaries tests dependencies browser"
if command -v semgrep >/dev/null 2>&1; then
  gates="$gates security"
elif [ -n "$CI" ]; then
  echo "FAIL  security: semgrep is missing"
  exit 1
else
  echo "SKIP  security: install semgrep to run it here. CI runs it."
fi

for gate in $gates; do
  ("$gate" >"$logs/$gate" 2>&1; echo $? >"$logs/$gate.exit") &
done
wait

failed=0
for gate in $gates; do
  if [ "$(cat "$logs/$gate.exit")" = 0 ]; then
    echo "pass  $gate"
  else
    failed=1
    echo "FAIL  $gate"
    cat "$logs/$gate"
  fi
done
exit $failed
