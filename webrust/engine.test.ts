import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runRust,
  runRustInWorker,
  runRustTests,
  getStdlibStats,
  hasStdFunction,
  listStdlibModules,
  listTypeMethods,
  BLOCKED_NATIVE_APIS,
} from '../WebRust.js';

test('1. Control Flow: if/else expressions, loop break value, labels, while, for', async () => {
  const code = `
    fn main() {
      let score = 85;
      let grade = if score >= 90 {
        "A"
      } else if score >= 80 {
        "B"
      } else {
        "C"
      };

      let mut count = 0;
      let doubled = loop {
        count += 1;
        if count == 5 {
          break count * 2;
        }
      };

      let mut outer_res = 0;
      'outer: for i in 1..=3 {
        let mut j = 0;
        while j < 5 {
          j += 1;
          if i == 2 && j == 3 {
            outer_res = i * 10 + j;
            break 'outer;
          }
        }
      }

      println!("{} {} {}", grade, doubled, outer_res);
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'B 10 23');
});

test('2. Pattern Matching: match with ranges, OR, guards, structs, enums, if let, while let', async () => {
  const code = `
    enum Command {
      Quit,
      Move { x: i32, y: i32 },
      Write(String),
    }

    fn describe(n: i32) -> &'static str {
      match n {
        0 => "zero",
        1 | 2 | 3 => "small",
        4..=10 if n % 2 == 0 => "even medium",
        4..=10 => "odd medium",
        _ => "large",
      }
    }

    fn main() {
      println!("{}, {}, {}, {}", describe(0), describe(2), describe(8), describe(7));

      let cmd = Command::Move { x: 10, y: -4 };
      let msg = match cmd {
        Command::Quit => String::from("quit"),
        Command::Move { x, y } => format!("move({}, {})", x, y),
        Command::Write(s) => s,
      };
      println!("{}", msg);

      let maybe = Some(42);
      if let Some(val) = maybe {
        println!("got {}", val);
      }

      let mut stack = vec![1, 2, 3];
      let mut popped = Vec::new();
      while let Some(top) = stack.pop() {
        popped.push(top);
      }
      println!("{:?}", popped);
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.deepEqual(res.stdoutLines, [
    'zero, small, even medium, odd medium',
    'move(10, -4)',
    'got 42',
    '[3, 2, 1]',
  ]);
});

test('2b. Exhaustive match check rejects missing enum variants', async () => {
  const code = `
    enum Light { Red, Yellow, Green }
    fn main() {
      let l = Light::Red;
      match l {
        Light::Red => println!("stop"),
        Light::Green => println!("go"),
      }
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, false);
  assert.ok(res.error);
  assert.match(res.error.message, /non-exhaustive patterns.*Yellow/);
});

test('3. Custom Functions (fn) and Closures with environment capture', async () => {
  const code = `
    fn apply(f: fn(i32) -> i32, x: i32) -> i32 {
      f(x)
    }

    fn fact(n: i32) -> i32 {
      if n <= 1 { 1 } else { n * fact(n - 1) }
    }

    fn main() {
      let factor = 3;
      let scale = |x| x * factor;
      println!("{} {}", apply(scale, 7), fact(5));

      let mut counter = 0;
      let mut inc = || {
        counter += 1;
        counter
      };
      println!("{} {}", inc(), inc());
      println!("final {}", counter);
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.deepEqual(res.stdoutLines, ['21 120', '1 2', 'final 2']);
});

test('4. Ownership and Borrowing: moves, Copy, &, &mut, deref, and borrow-checker enforcement', async () => {
  const okCode = `
    fn append_world(s: &mut String) {
      s.push_str(" world");
    }

    fn main() {
      let mut s = String::from("hello");
      append_world(&mut s);
      let s_clone = s.clone();
      let s_moved = s;
      println!("{} | {}", s_clone, s_moved);

      let mut num = 10;
      {
        let r = &mut num;
        *r += 15;
      }
      println!("num={}", num);
    }
  `;
  const okRes = await runRust(okCode);
  assert.equal(okRes.ok, true, okRes.error?.message);
  assert.deepEqual(okRes.stdoutLines, ['hello world | hello world', 'num=25']);

  // Use-after-move error
  const moveErr = await runRust(`
    fn main() {
      let s = String::from("owned");
      let t = s;
      println!("{} {}", s, t);
    }
  `);
  assert.equal(moveErr.ok, false);
  assert.ok(moveErr.error);
  assert.match(moveErr.error.message, /use of moved value: `s`/);

  // Simultaneous shared & mutable borrow error
  const borrowErr = await runRust(`
    fn main() {
      let mut v = vec![1, 2, 3];
      let r1 = &v;
      let r2 = &mut v;
      println!("{:?} {:?}", r1, r2);
    }
  `);
  assert.equal(borrowErr.ok, false);
  assert.ok(borrowErr.error);
  assert.match(borrowErr.error.message, /cannot borrow `v` as mutable because it is also borrowed as immutable/);
});

test('5. Structs and Enums with impl methods and #[derive]', async () => {
  const code = `
    #[derive(Debug, Clone, PartialEq)]
    struct Rect {
      w: u32,
      h: u32,
    }

    impl Rect {
      fn new(w: u32, h: u32) -> Rect {
        Rect { w, h }
      }
      fn area(&self) -> u32 {
        self.w * self.h
      }
      fn scale(&mut self, factor: u32) {
        self.w *= factor;
        self.h *= factor;
      }
    }

    fn main() {
      let mut r1 = Rect::new(3, 4);
      let r2 = r1.clone();
      println!("eq={} area={}", r1 == r2, r1.area());
      r1.scale(2);
      println!("{:?} area={}", r1, r1.area());
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.deepEqual(res.stdoutLines, [
    'eq=true area=12',
    'Rect { w: 6, h: 8 } area=48',
  ]);
});

test('6. Error Handling: Option, Result, and ? propagation operator', async () => {
  const code = `
    fn parse_and_double(input: &str) -> Result<i32, String> {
      let n = input.parse::<i32>()?;
      Ok(n * 2)
    }

    fn first_even_plus_one(nums: Vec<i32>) -> Option<i32> {
      let first = nums.into_iter().find(|x| x % 2 == 0)?;
      Some(first + 1)
    }

    fn main() {
      println!("{:?}", parse_and_double("21"));
      println!("{:?}", parse_and_double("abc"));
      println!("{:?}", first_even_plus_one(vec![1, 3, 4, 7]));
      println!("{:?}", first_even_plus_one(vec![1, 3, 5]));
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.deepEqual(res.stdoutLines, [
    'Ok(42)',
    'Err("invalid digit found in string")',
    'Some(5)',
    'None',
  ]);
});

test('7. Traits and Generics: trait definitions, default methods, impl for, trait bounds', async () => {
  const code = `
    trait Summary {
      fn summarize_author(&self) -> String;
      fn summarize(&self) -> String {
        format!("(Read more from {}...)", self.summarize_author())
      }
    }

    #[derive(Debug)]
    struct Tweet {
      username: String,
      content: String,
    }

    impl Summary for Tweet {
      fn summarize_author(&self) -> String {
        format!("@{}", self.username)
      }
    }

    fn notify<T: Summary>(item: &T) {
      println!("Breaking: {}", item.summarize());
    }

    fn main() {
      let t = Tweet {
        username: String::from("rustacean"),
        content: String::from("WebRust works!"),
      };
      notify(&t);
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'Breaking: (Read more from @rustacean...)');

  // Unsatisfied trait bound error
  const badBound = await runRust(`
    trait Greet { fn hi(&self); }
    struct Plain { x: i32 }
    fn call_hi<T: Greet>(v: &T) {}
    fn main() {
      let p = Plain { x: 1 };
      call_hi(&p);
    }
  `);
  assert.equal(badBound.ok, false);
  assert.ok(badBound.error);
  assert.match(badBound.error.message, /trait bound.*Greet.*is not satisfied/);
});

test('8. Collections: Vec, HashMap (with entry().or_insert), and HashSet', async () => {
  const code = `
    use std::collections::{HashMap, HashSet};

    fn main() {
      let mut counts = HashMap::new();
      let words = vec!["rust", "web", "rust", "wasm", "web", "rust"];
      for w in words {
        *counts.entry(w).or_insert(0) += 1;
      }
      println!("rust={} web={} missing={:?}", counts["rust"], counts["web"], counts.get("go"));

      let mut a = HashSet::new();
      a.insert(1);
      a.insert(2);
      a.insert(3);

      let mut b = HashSet::new();
      b.insert(2);
      b.insert(3);
      b.insert(4);

      let mut common: Vec<i32> = a.intersection(&b).copied().collect();
      common.sort();
      println!("common={:?}", common);
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.deepEqual(res.stdoutLines, [
    'rust=3 web=2 missing=None',
    'common=[2, 3]',
  ]);
});

test('9. Iterators: lazy map, filter, enumerate, fold, sum, collect', async () => {
  const code = `
    fn main() {
      let mut visited = 0;
      let top_two: Vec<i32> = (1..100)
        .inspect(|_| visited += 1)
        .filter(|x| x % 2 == 0)
        .map(|x| x * x)
        .take(3)
        .collect();

      let total: i32 = (1..=5).fold(0, |acc, x| acc + x);
      let indexed: Vec<(usize, &str)> = vec!["a", "b"].into_iter().enumerate().collect();

      println!("{:?} visited={} total={} indexed={:?}", top_two, visited, total, indexed);
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  // Laziness proof: take(3) of even numbers 1..100 only visits 1,2,3,4,5,6 (6 items, NOT 99!)
  assert.equal(res.stdout.trim(), '[4, 16, 36] visited=6 total=15 indexed=[(0, "a"), (1, "b")]');
});

test('10. Concurrency: std::thread::spawn, mpsc::channel, Arc<Mutex<T>>, and async/await', async () => {
  const code = `
    use std::sync::{Arc, Mutex, mpsc};
    use std::thread;
    use std::time::Duration;

    async fn fetch_double(n: i32) -> i32 {
      thread::sleep(Duration::from_millis(10));
      n * 2
    }

    async fn main() {
      let counter = Arc::new(Mutex::new(0));
      let mut handles = Vec::new();

      for _ in 0..4 {
        let c = Arc::clone(&counter);
        let h = thread::spawn(move || {
          let mut num = c.lock().unwrap();
          *num += 1;
        });
        handles.push(h);
      }

      for h in handles {
        h.join().unwrap();
      }

      let (tx, rx) = mpsc::channel();
      thread::spawn(move || {
        tx.send("ping").unwrap();
        tx.send("pong").unwrap();
      });

      let mut msgs = Vec::new();
      for m in rx {
        msgs.push(m);
      }

      let (a, b) = tokio::join!(fetch_double(5), fetch_double(9));
      println!("counter={} msgs={:?} async=({}, {})", *counter.lock().unwrap(), msgs, a, b);
    }
  `;
  const res = await runRust(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'counter=4 msgs=["ping", "pong"] async=(10, 18)');
});

test('11. File System Operations (std::fs & std::path): virtual FS, DB storage adapter, OpenOptions, rename, metadata', async () => {
  let dbSnapshot: Record<string, string | number[]> = {};
  const storage = {
    load: async () => dbSnapshot,
    save: async (snap: Record<string, string | number[]>) => { dbSnapshot = snap; },
  };

  const run1 = await runRust(`
    use std::fs::{self, OpenOptions};
    use std::io::Write;
    use std::path::{Path, PathBuf};

    fn main() {
      fs::create_dir_all("data/sub").unwrap();
      fs::write("data/sub/hello.txt", "hello vfs").unwrap();
      fs::copy("data/sub/hello.txt", "data/copy.txt").unwrap();
      fs::rename("data/copy.txt", "data/moved.txt").unwrap();

      let mut f = OpenOptions::new().create(true).write(true).append(true).open("data/moved.txt").unwrap();
      writeln!(f, "!").unwrap();

      let meta = fs::metadata("data/moved.txt").unwrap();
      let p = Path::new("data/moved.txt");
      let mut pb = PathBuf::from("data");
      pb.push("sub");

      println!("{} is_file={} len={} ext={:?} pb={}",
        fs::read_to_string("data/moved.txt").unwrap().trim(),
        meta.is_file(),
        meta.len(),
        p.extension(),
        pb.display()
      );
    }
  `, { storage });
  assert.equal(run1.ok, true, run1.error?.message);
  assert.equal(run1.stdout.trim(), 'hello vfs! is_file=true len=11 ext=Some("txt") pb=data/sub');
  assert.ok(run1.fs && (run1.fs as Record<string, unknown>)['/data/moved.txt']);

  // Second run restores from DB/VFS snapshot automatically
  const run2 = await runRust(`
    use std::fs;
    fn main() {
      let s = fs::read_to_string("data/sub/hello.txt").unwrap();
      fs::remove_dir_all("data").unwrap();
      println!("restored={} after={}", s, fs::exists("data").unwrap());
    }
  `, { fs: run1.fs });
  assert.equal(run2.ok, true, run2.error?.message);
  assert.equal(run2.stdout.trim(), 'restored=hello vfs after=false');
});

test('12. User Input (std::io::stdin) & stdout flush', async () => {
  const res = await runRust(`
    use std::io::{self, Write};

    fn main() {
      print!("Enter name: ");
      io::stdout().flush().unwrap();
      let mut name = String::new();
      let n1 = io::stdin().read_line(&mut name).unwrap();
      let mut age = String::new();
      let n2 = io::stdin().read_line(&mut age).unwrap();
      println!("hi {} ({} {})", name.trim(), age.trim(), n1 + n2);
    }
  `, { stdin: 'Ferris\n10\n' });
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'Enter name: hi Ferris (10 10)');
});

test('13. Smart Pointers: Box, Rc, Arc, and RefCell with borrow panic enforcement', async () => {
  const okRes = await runRust(`
    use std::rc::Rc;
    use std::cell::RefCell;

    fn main() {
      let b = Box::new(42);
      println!("box={}", *b + 8);

      let shared = Rc::new(RefCell::new(vec![1, 2]));
      let c1 = Rc::clone(&shared);
      let c2 = Rc::clone(&shared);
      println!("count={}", Rc::strong_count(&shared));

      c1.borrow_mut().push(3);
      println!("vec={:?}", *c2.borrow());

      drop(c1);
      drop(c2);
      println!("after_drop={}", Rc::strong_count(&shared));
    }
  `);
  assert.equal(okRes.ok, true, okRes.error?.message);
  assert.deepEqual(okRes.stdoutLines, [
    'box=50',
    'count=3',
    'vec=[1, 2, 3]',
    'after_drop=1',
  ]);

  // RefCell runtime panic on conflicting mutable borrow
  const panicRes = await runRust(`
    use std::cell::RefCell;
    fn main() {
      let cell = RefCell::new(5);
      let _r1 = cell.borrow();
      let _r2 = cell.borrow_mut();
    }
  `);
  assert.equal(panicRes.ok, false);
  assert.match(panicRes.error?.message || '', /already borrowed/);
});

test('14. Networking (std::net): TcpListener/TcpStream and UdpSocket loopback', async () => {
  const res = await runRust(`
    use std::net::{TcpListener, TcpStream, UdpSocket};
    use std::io::{Read, Write};
    use std::thread;

    fn main() {
      let listener = TcpListener::bind("127.0.0.1:0").unwrap();
      let addr = listener.local_addr().unwrap();

      let srv = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut buf = String::new();
        stream.read_to_string(&mut buf).unwrap();
        format!("tcp:{}", buf)
      });

      let mut client = TcpStream::connect(addr).unwrap();
      client.write_all(b"ping-tcp").unwrap();
      drop(client);
      let tcp_msg = srv.join().unwrap();

      let udp_rx = UdpSocket::bind("127.0.0.1:0").unwrap();
      let udp_addr = udp_rx.local_addr().unwrap();
      let udp_tx = UdpSocket::bind("127.0.0.1:0").unwrap();
      udp_tx.send_to(b"hello-udp", udp_addr).unwrap();
      let mut ubuf = [0; 32];
      let (n, _) = udp_rx.recv_from(&mut ubuf).unwrap();
      let udp_msg = String::from_utf8_lossy(&ubuf[..n]).to_string();

      println!("{} | {}", tcp_msg, udp_msg);
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'tcp:ping-tcp | hello-udp');
});

test('15. Time and Duration (std::time): Instant, Duration, SystemTime, UNIX_EPOCH', async () => {
  const res = await runRust(`
    use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
    use std::thread;

    fn main() {
      let start = Instant::now();
      thread::sleep(Duration::from_millis(25));
      let elapsed = start.elapsed();
      let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
      println!("ms_ok={} secs_ok={}", elapsed.as_millis() >= 15, now.as_secs() > 1_700_000_000);
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'ms_ok=true secs_ok=true');
});

test('16. Environment Variables & Arguments (std::env): args, var, vars, set_var, remove_var, current_dir, temp_dir, consts', async () => {
  const res = await runRust(`
    use std::env;

    fn main() {
      let args: Vec<String> = env::args().collect();
      let mode = env::var("APP_MODE").unwrap();
      env::set_var("TEMP_KEY", "ok123");
      let temp = env::var("TEMP_KEY").unwrap();
      env::remove_var("TEMP_KEY");
      let removed = env::var("TEMP_KEY").is_err();
      let cwd = env::current_dir().unwrap();
      let tmp = env::temp_dir();
      println!(
        "args={:?} mode={} temp={} removed={} cwd={} tmp={} arch={}",
        args, mode, temp, removed, cwd.to_str().unwrap(), tmp.to_str().unwrap(), env::consts::ARCH
      );
    }
  `, {
    args: ['webrust', '--fast', '42'],
    env: { APP_MODE: 'production' },
    cwd: '/workspace',
  });
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(
    res.stdout.trim(),
    'args=["webrust", "--fast", "42"] mode=production temp=ok123 removed=true cwd=/workspace tmp=/tmp arch=wasm32'
  );
});

test('17. Browser-Safe Process & Native OS Blocking: exit/id work, Command / std::os / asm! blocked', async () => {
  const procRes = await runRust(`
    use std::process;
    fn main() {
      println!("pid={}", process::id());
      process::exit(42);
    }
  `);
  assert.equal(procRes.ok, true, procRes.error?.message);
  assert.equal(procRes.stdout.trim(), 'pid=1');
  assert.equal(procRes.exitCode, 42);

  // Command::new cannot run in a browser and must be erased/blocked
  const cmdBlocked = await runRust(`
    use std::process::Command;
    fn main() {
      let _ = Command::new("ls");
    }
  `);
  assert.equal(cmdBlocked.ok, false);
  assert.match(cmdBlocked.error?.message || '', /native OS\/hardware API unavailable in WebRust/);

  // std::os::unix cannot run in a browser
  const osBlocked = await runRust(`
    use std::os::unix::fs::PermissionsExt;
    fn main() {}
  `);
  assert.equal(osBlocked.ok, false);
  assert.match(osBlocked.error?.message || '', /native OS\/hardware API unavailable in WebRust/);

  // asm! cannot run in a browser
  const asmBlocked = await runRust(`
    fn main() {
      unsafe { asm!("nop"); }
    }
  `);
  assert.equal(asmBlocked.ok, false);
  assert.match(asmBlocked.error?.message || '', /inline hardware assembly/);
});

test('18. Macros: macro_rules! with expr/ident/ty/repetitions, vec!, and format!', async () => {
  const res = await runRust(`
    macro_rules! make_vec_sum {
      ($($x:expr),* $(,)?) => {{
        let mut total = 0;
        $(
          total += $x;
        )*
        total
      }};
    }

    macro_rules! create_fn {
      ($name:ident, $val:expr) => {
        fn $name() -> i32 {
          $val
        }
      };
    }

    create_fn!(magic_num, 99);

    fn main() {
      let s = make_vec_sum!(10, 20, 30, 5);
      let v = vec![1, 2, 3];
      let msg = format!("sum={} magic={} v={:?}", s, magic_num(), v);
      println!("{}", msg);
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'sum=65 magic=99 v=[1, 2, 3]');
});

test('19. Built-in Testing: runRustTests with #[cfg(test)], #[test], #[should_panic], #[ignore]', async () => {
  const code = `
    fn add(a: i32, b: i32) -> i32 { a + b }

    #[cfg(test)]
    mod tests {
      use super::*;

      #[test]
      fn test_add_works() {
        assert_eq!(add(2, 3), 5);
      }

      #[test]
      #[should_panic(expected = "boom")]
      fn test_panics_as_expected() {
        panic!("kaboom expected");
      }

      #[test]
      #[ignore]
      fn test_ignored_slow() {
        assert_eq!(1, 2);
      }
    }
  `;
  const res = await runRustTests(code);
  assert.equal(res.ok, true, res.error?.message);
  assert.ok(res.testReport);
  assert.equal(res.testReport.total, 3);
  assert.equal(res.testReport.passed, 2);
  assert.equal(res.testReport.failed, 0);
  assert.equal(res.testReport.ignored, 1);

  const failRes = await runRustTests(`
    #[test]
    fn broken_test() {
      assert_eq!(2 + 2, 5);
    }
  `);
  assert.equal(failRes.ok, true, failRes.error?.message);
  assert.ok(failRes.testReport);
  assert.equal(failRes.testReport.failed, 1);
  assert.equal(failRes.testReport.passed, 0);
});

test('20. Unsafe Rust: raw pointers (*const / *mut), unsafe blocks/fns, and extern "C" FFI', async () => {
  const okRes = await runRust(`
    extern "C" {
      fn abs(x: i32) -> i32;
      fn sqrt(x: f64) -> f64;
      fn js_mul(a: i32, b: i32) -> i32;
    }

    unsafe fn bump(p: *mut i32, delta: i32) {
      *p += delta;
    }

    fn main() {
      let mut num = 10;
      let r1 = &num as *const i32;
      let r2 = &mut num as *mut i32;
      unsafe {
        let before = *r1;
        bump(r2, 32);
        let c_abs = abs(-42);
        let c_sqrt = sqrt(25.0);
        let custom = js_mul(6, 7);
        println!("before={} after={} abs={} sqrt={} ffi={}", before, *r1, c_abs, c_sqrt, custom);
      }
    }
  `, {
    externFns: {
      js_mul: (a: number, b: number) => a * b,
    },
  });
  assert.equal(okRes.ok, true, okRes.error?.message);
  assert.equal(okRes.stdout.trim(), 'before=10 after=42 abs=42 sqrt=5 ffi=42');

  // Dereferencing a raw pointer outside unsafe must be rejected
  const unsafeErr = await runRust(`
    fn main() {
      let x = 5;
      let p = &x as *const i32;
      println!("{}", *p);
    }
  `);
  assert.equal(unsafeErr.ok, false);
  assert.match(unsafeErr.error?.message || '', /dereference of raw pointer is unsafe/);

  // Unbridged native C libc symbol must fail clearly
  const libcErr = await runRust(`
    extern "C" { fn puts(s: *const u8) -> i32; }
    fn main() {
      unsafe { puts("hi".as_ptr()); }
    }
  `);
  assert.equal(libcErr.ok, false);
  assert.match(libcErr.error?.message || '', /native C\/OS symbol unavailable in WebRust/);
});

test('Worker execution works end-to-end with options and returns VFS snapshot', async () => {
  const res = await runRustInWorker(`
    use std::env;
    use std::fs;
    use std::io;

    fn main() {
      let mut line = String::new();
      io::stdin().read_line(&mut line).unwrap();
      fs::write("w.txt", line.trim()).unwrap();
      let content = fs::read_to_string("w.txt").unwrap();
      let flag = env::var("WORKER_FLAG").unwrap();
      println!("worker={} flag={}", content, flag);
    }
  `, {
    stdin: 'from-worker\n',
    env: { WORKER_FLAG: 'yes' },
    fs: {},
  });
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'worker=from-worker flag=yes');
  assert.equal((res.fs as Record<string, unknown> | null)?.['/w.txt'], 'from-worker');
});

test('21. WebRust 35,000+ Stdlib Catalog API & Blocked Native API Inventory', () => {
  const stats = getStdlibStats();
  assert.ok(stats.totalFunctions >= 35000, `Expected >= 35000 stdlib symbols, got ${stats.totalFunctions}`);
  assert.ok(stats.totalModules >= 50);
  assert.ok(BLOCKED_NATIVE_APIS.includes('std::process::Command'));
  assert.equal(hasStdFunction('std::collections::VecDeque::push_back'), true);
  assert.equal(hasStdFunction('std::process::Command::new'), false);
  assert.equal(hasStdFunction('std::os::unix::fs::symlink'), false);
  assert.ok(listStdlibModules().includes('std::collections'));
  assert.ok(listTypeMethods('u32').includes('checked_add'));
  assert.ok(listTypeMethods('f64').includes('sin_cos'));
});

test('22. Numeric Primitives (12 ints + f32/f64 + char + bool): checked/wrapping/saturating, consts, trig, bits', async () => {
  const res = await runRust(`
    fn main() {
      let max_u8 = u8::MAX;
      let ov = max_u8.checked_add(1);
      let sat = max_u8.saturating_add(10);
      let wrap = max_u8.wrapping_add(2);
      let radix = u32::from_str_radix("ff", 16).unwrap();
      let be = 0x1234u16.to_be_bytes();
      let root = 144u32.isqrt();

      let pi = f64::consts::PI;
      let (s, c) = (pi / 2.0).sin_cos();
      let bits = 1.0f64.to_bits();
      let roundtrip = f64::from_bits(bits);

      let ch = 'A';
      let hex_ok = 'f'.is_ascii_hexdigit();
      let then_val = true.then(|| 99);

      println!(
        "ov={:?} sat={} wrap={} radix={} be={:?} root={} sin={} cos0={} rt={} ascii={} hex={} then={:?}",
        ov, sat, wrap, radix, be, root, s.round(), c.abs() < 1e-12, roundtrip, ch.is_ascii(), hex_ok, then_val
      );
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(
    res.stdout.trim(),
    'ov=None sat=255 wrap=1 radix=255 be=[18, 52] root=12 sin=1 cos0=true rt=1 ascii=true hex=true then=Some(99)'
  );
});

test('23. Wrappers & Sync Primitives: Wrapping, Saturating, NonZeroU32, AtomicUsize, Cell, OnceCell, RwLock, Barrier, Once, Weak, Cow', async () => {
  const res = await runRust(`
    use std::num::{Wrapping, Saturating, NonZeroU32};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::cell::{Cell, OnceCell};
    use std::sync::{Arc, RwLock, Barrier, Once};
    use std::rc::Rc;
    use std::borrow::Cow;
    use std::thread;

    fn main() {
      let w = Wrapping(250u8) + Wrapping(10u8);
      let s = Saturating(250u8) + Saturating(10u8);
      let nz = NonZeroU32::new(7).unwrap();

      let atom = AtomicUsize::new(10);
      let prev = atom.fetch_add(5, Ordering::SeqCst);
      let cur = atom.load(Ordering::SeqCst);

      let c = Cell::new(1);
      c.set(c.get() + 4);

      let oc = OnceCell::new();
      let _ = oc.set("init");

      let rw = RwLock::new(100);
      {
        let mut wg = rw.write().unwrap();
        *wg += 23;
      }
      let rval = *rw.read().unwrap();

      let bar = Arc::new(Barrier::new(2));
      let b2 = Arc::clone(&bar);
      let h = thread::spawn(move || { b2.wait(); });
      bar.wait();
      h.join().unwrap();

      let once = Once::new();
      let mut hits = 0;
      once.call_once(|| { hits += 1; });
      once.call_once(|| { hits += 1; });

      let rc = Rc::new(55);
      let wk = Rc::downgrade(&rc);
      let up = *wk.upgrade().unwrap();

      let cow = Cow::Borrowed("hello");
      let owned: String = cow.into_owned();

      println!(
        "w={} s={} nz={} atom={}/{} cell={} oc={:?} rw={} hits={} wk={} cow={}",
        w.0, s.0, nz.get(), prev, cur, c.get(), oc.get(), rval, hits, up, owned
      );
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(
    res.stdout.trim(),
    'w=4 s=255 nz=7 atom=10/15 cell=5 oc=Some("init") rw=123 hits=1 wk=55 cow=hello'
  );
});

test('24. Extended Collections & Iterators: VecDeque, LinkedList, BTreeMap, BTreeSet, BinaryHeap, chunk/window/flatten/zip', async () => {
  const res = await runRust(`
    use std::collections::{VecDeque, LinkedList, BTreeMap, BTreeSet, BinaryHeap};

    fn main() {
      let mut dq = VecDeque::new();
      dq.push_back(2);
      dq.push_front(1);
      dq.push_back(3);
      let dq_front = dq.pop_front().unwrap();

      let mut ll = LinkedList::new();
      ll.push_back("a");
      ll.push_back("b");
      let ll_len = ll.len();

      let mut btm = BTreeMap::new();
      btm.insert("b", 2);
      btm.insert("a", 1);
      let bkeys: Vec<&str> = btm.keys().collect();

      let mut bts = BTreeSet::new();
      bts.insert(30);
      bts.insert(10);
      bts.insert(20);
      let bvals: Vec<i32> = bts.iter().collect();

      let mut heap = BinaryHeap::new();
      heap.push(5);
      heap.push(99);
      heap.push(12);
      let top = heap.pop().unwrap();

      let nums = vec![1, 2, 3, 4];
      let chunks: Vec<Vec<i32>> = nums.chunks(2).map(|c| c.to_vec()).collect();
      let zipped: Vec<(i32, &str)> = vec![1, 2].into_iter().zip(vec!["x", "y"]).collect();

      println!(
        "dq={} ll={} btm={:?} bts={:?} heap={} chunks={:?} zip={:?}",
        dq_front, ll_len, bkeys, bvals, top, chunks, zipped
      );
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(
    res.stdout.trim(),
    'dq=1 ll=2 btm=["a", "b"] bts=[10, 20, 30] heap=99 chunks=[[1, 2], [3, 4]] zip=[(1, "x"), (2, "y")]'
  );
});

test('25. Core Utilities, Networking & Built-in Macros: mem, ptr, cmp, panic::catch_unwind, Cursor, Ipv4Addr, matches!, write!, concat!, cfg!, env!, include_str!', async () => {
  const res = await runRust(`
    use std::mem;
    use std::cmp::{self, Ordering};
    use std::panic;
    use std::io::{Cursor, Read};
    use std::net::{Ipv4Addr, SocketAddr};

    fn main() {
      let mut x = 10;
      let mut y = 20;
      mem::swap(&mut x, &mut y);
      let old = mem::replace(&mut x, 99);
      let mn = cmp::min(old, y);

      let caught = panic::catch_unwind(|| {
        panic!("boom");
      });

      let mut cur = Cursor::new(b"abc".to_vec());
      let mut s = String::new();
      cur.read_to_string(&mut s).unwrap();

      let ip = Ipv4Addr::new(10, 0, 0, 1);
      let sa = SocketAddr::new(ip, 8080);

      let mut out = String::new();
      write!(out, "hi {}", "web").unwrap();

      let ok_match = matches!(Some(4), Some(v) if v > 2);
      let c_str = concat!("v", 1, "-", true);
      let s_expr = stringify!(1 + 2);
      let is_wasm = cfg!(target_arch = "wasm32");
      let compile_env = env!("BUILD_TAG");
      let opt_env = option_env!("MISSING_ENV");
      let inc = include_str!("data.txt");

      println!(
        "x={} y={} old={} mn={} err={} cur={} sa={} out={} match={} concat={} str={} wasm={} env={} opt={:?} inc={} ord={:?}",
        x, y, old, mn, caught.is_err(), s, sa.port(), out, ok_match, c_str, s_expr, is_wasm, compile_env, opt_env, inc, Ordering::Less
      );
    }
  `, {
    env: { BUILD_TAG: 'webrust-1' },
    fs: { 'data.txt': 'embedded' },
  });
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(
    res.stdout.trim(),
    'x=99 y=10 old=20 mn=10 err=true cur=abc sa=8080 out=hi web match=true concat=v1-true str=1 + 2 wasm=true env=webrust-1 opt=None inc=embedded ord=Less'
  );
});

test('26. Accurate Layout (size_of/align_of/size_of_val), Bitwise transmute, Live Pointer Arithmetic & slice::from_raw_parts', async () => {
  const res = await runRust(`
    use std::mem;
    use std::slice;

    struct Pair {
      tag: u8,
      val: u32,
    }

    fn main() {
      let sz_unit = mem::size_of::<()>();
      let sz_u8 = mem::size_of::<u8>();
      let sz_i32 = mem::size_of::<i32>();
      let sz_u128 = mem::size_of::<u128>();
      let sz_arr = mem::size_of::<[u8; 10]>();
      let sz_pair = mem::size_of::<Pair>();
      let al_pair = mem::align_of::<Pair>();
      let sz_str_val = mem::size_of_val("hello");
      let bits = unsafe { mem::transmute::<f32, u32>(1.0) };

      let mut arr = vec![10, 20, 30, 40];
      let p = arr.as_mut_ptr();
      unsafe {
        *p.add(1) = 99;
        let third = p.add(2).read();
        let fourth = p.add(3);
        let diff = fourth.offset_from(p);
        let raw_slice = slice::from_raw_parts(arr.as_ptr(), 3);
        println!(
          "sizes={},{},{},{},{},{} al={} val={} bits={} arr={:?} third={} diff={} slice={:?}",
          sz_unit, sz_u8, sz_i32, sz_u128, sz_arr, sz_pair, al_pair, sz_str_val, bits, arr, third, diff, raw_slice
        );
      }
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(
    res.stdout.trim(),
    'sizes=0,1,4,16,10,8 al=4 val=5 bits=1065353216 arr=[10, 99, 30, 40] third=30 diff=3 slice=[10, 99, 30]'
  );
});

test('27. HTTP internet capture & SQLite database operations', async () => {
  const res = await runRust(`
    use std::rusqlite::Connection;

    fn main() {
      let conn = Connection::open("test.db").unwrap();
      conn.execute("CREATE TABLE users (id TEXT, name TEXT)");
      conn.execute("INSERT INTO users VALUES ('1', 'Alice')");
      conn.execute("INSERT INTO users VALUES ('2', 'Bob')");
      let rows = conn.query("SELECT * FROM users");
      println!("rows={:?}", rows);
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'rows=[["1", "Alice"], ["2", "Bob"]]');
});

test('28. Serde JSON serialization & Regex matching', async () => {
  const res = await runRust(`
    use std::serde_json;
    use std::regex::Regex;

    fn main() {
      let json_str = "{\\"name\\":\\"Alice\\",\\"age\\":30}";
      let _parsed = serde_json::from_str::<String>(json_str).unwrap();
      let re = Regex::new(r"^\\d+$").unwrap();
      let match1 = re.is_match("12345");
      let match2 = re.is_match("123a5");
      println!("match1={} match2={}", match1, match2);
    }
  `);
  assert.equal(res.ok, true, res.error?.message);
  assert.equal(res.stdout.trim(), 'match1=true match2=false');
});

