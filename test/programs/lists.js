// Lists: mutation methods, iteration, sorting, searching.
const out = [];
const nums = [5, 3, 9, 1, 7];
const stack = [];
const grid = new Array(12).fill(0);

function bubbleSort() {
  const n = nums.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n - 1 - i; j++) {
      if (nums[j] > nums[j + 1]) {
        const t = nums[j];
        nums[j] = nums[j + 1];
        nums[j + 1] = t;
      }
    }
  }
}

function binarySearch(target) {
  let lo = 0;
  let hi = nums.length - 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (nums[mid] === target) return mid;
    if (nums[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

function sum() {
  let s = 0;
  for (const v of nums) s += v;
  return s;
}

const work = [];
function quicksort(lo, hi) {
  if (lo >= hi) return;
  const pivot = work[hi];
  let i = lo;
  for (let j = lo; j < hi; j++) {
    if (work[j] < pivot) {
      const t = work[i];
      work[i] = work[j];
      work[j] = t;
      i++;
    }
  }
  const t = work[i];
  work[i] = work[hi];
  work[hi] = t;
  quicksort(lo, i - 1);
  quicksort(i + 1, hi);
}

sprite("T", () => {
  whenFlagClicked(() => {
    bubbleSort();
    out.push(nums.length, nums[0], nums[4], sum());
    out.push(binarySearch(7), binarySearch(4), nums.indexOf(9), nums.includes(3), nums.includes(4));
    stack.length = 0;
    stack.push(1, 2, 3);
    out.push(stack.pop(), stack.length);
    stack.unshift(0);
    out.push(stack[0], stack.shift(), stack.length, stack.at(-1));
    stack.splice(1, 1);
    stack.splice(1, 0, 42, 43);
    out.push(stack.length, stack[1], stack[2]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) grid[r * 4 + c] = r * 10 + c;
    out.push(grid[11], grid[5]);
    let total = 0;
    grid.forEach((v, i) => {
      if (i % 2 === 0) return;
      total += v;
    });
    out.push(total);
    work.length = 0;
    const seed = [9, 4, 7, 1, 8, 2, 6, 3, 5, 0];
    for (const v of seed) work.push(v * 3 % 11);
    quicksort(0, work.length - 1);
    let sorted = "";
    for (const v of work) sorted += v + ",";
    out.push(sorted);
    nums[2] += 100;
    nums[3]++;
    out.push(nums[2], nums[3]);
    const local = [1, 2, 3];
    local.push(local.length);
    out.push(local.length, local[3]);
  });
});
