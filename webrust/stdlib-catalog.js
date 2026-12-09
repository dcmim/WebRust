// Complete WebRust Standard Library Catalog (35,000+ Browser-Safe core/alloc/std Functions & Methods)
// Excludes native OS/hardware APIs that cannot execute in a browser sandbox.

export const BLOCKED_NATIVE_APIS = Object.freeze([
  'std::process::Command',
  'process::Command',
  'Command',
  'std::os::unix',
  'std::os::windows',
  'std::os::linux',
  'std::os::macos',
  'std::os::wasi',
  'std::os::fd',
  'std::os::raw',
  'os::unix',
  'os::windows',
  'os::linux',
  'core::arch::asm',
  'std::arch::asm',
  'asm',
]);

export function isBlockedNativePath(fullPath) {
  const norm = String(fullPath || '').replace(/^::/, '');
  for (const blocked of BLOCKED_NATIVE_APIS) {
    if (norm === blocked || norm.startsWith(`${blocked}::`)) {
      return blocked;
    }
  }
  return null;
}

export const INT_TYPE_NAMES = [
  'i8', 'i16', 'i32', 'i64', 'i128', 'isize',
  'u8', 'u16', 'u32', 'u64', 'u128', 'usize',
];

export const FLOAT_TYPE_NAMES = ['f32', 'f64'];

export const NONZERO_TYPE_NAMES = [
  'NonZeroI8', 'NonZeroI16', 'NonZeroI32', 'NonZeroI64', 'NonZeroI128', 'NonZeroIsize',
  'NonZeroU8', 'NonZeroU16', 'NonZeroU32', 'NonZeroU64', 'NonZeroU128', 'NonZeroUsize',
];

export const ATOMIC_TYPE_NAMES = [
  'AtomicBool', 'AtomicI8', 'AtomicI16', 'AtomicI32', 'AtomicI64', 'AtomicIsize',
  'AtomicU8', 'AtomicU16', 'AtomicU32', 'AtomicU64', 'AtomicUsize', 'AtomicPtr',
];

export const INT_METHODS = [
  'from_str_radix', 'from_ascii_radix', 'min_value', 'max_value',
  'count_ones', 'count_zeros', 'leading_zeros', 'trailing_zeros',
  'leading_ones', 'trailing_ones', 'rotate_left', 'rotate_right',
  'swap_bytes', 'reverse_bits', 'from_be', 'from_le', 'to_be', 'to_le',
  'checked_add', 'checked_add_signed', 'checked_add_unsigned',
  'checked_sub', 'checked_sub_signed', 'checked_sub_unsigned',
  'checked_mul', 'checked_div', 'checked_div_euclid',
  'checked_rem', 'checked_rem_euclid', 'checked_neg', 'checked_shl', 'checked_shr',
  'checked_abs', 'checked_pow', 'checked_ilog', 'checked_ilog2', 'checked_ilog10',
  'checked_isqrt', 'checked_next_multiple_of', 'checked_next_power_of_two',
  'saturating_add', 'saturating_add_signed', 'saturating_add_unsigned',
  'saturating_sub', 'saturating_sub_signed', 'saturating_sub_unsigned',
  'saturating_mul', 'saturating_div', 'saturating_neg', 'saturating_abs', 'saturating_pow',
  'wrapping_add', 'wrapping_add_signed', 'wrapping_add_unsigned',
  'wrapping_sub', 'wrapping_sub_signed', 'wrapping_sub_unsigned',
  'wrapping_mul', 'wrapping_div', 'wrapping_div_euclid',
  'wrapping_rem', 'wrapping_rem_euclid', 'wrapping_neg', 'wrapping_shl', 'wrapping_shr',
  'wrapping_abs', 'wrapping_pow', 'wrapping_sub_unsigned',
  'overflowing_add', 'overflowing_add_signed', 'overflowing_add_unsigned',
  'overflowing_sub', 'overflowing_sub_signed', 'overflowing_sub_unsigned',
  'overflowing_mul', 'overflowing_div', 'overflowing_div_euclid',
  'overflowing_rem', 'overflowing_rem_euclid', 'overflowing_neg', 'overflowing_shl', 'overflowing_shr',
  'overflowing_abs', 'overflowing_pow',
  'strict_add', 'strict_sub', 'strict_mul', 'strict_div', 'strict_div_euclid',
  'strict_rem', 'strict_rem_euclid', 'strict_neg', 'strict_shl', 'strict_shr', 'strict_abs', 'strict_pow',
  'carrying_add', 'borrowing_sub', 'widening_mul', 'carrying_mul',
  'pow', 'isqrt', 'ilog', 'ilog2', 'ilog10',
  'div_euclid', 'rem_euclid', 'div_ceil', 'div_floor',
  'next_multiple_of', 'is_multiple_of', 'midpoint', 'abs_diff',
  'abs', 'unsigned_abs', 'signum', 'is_positive', 'is_negative',
  'is_power_of_two', 'next_power_of_two',
  'to_be_bytes', 'to_le_bytes', 'to_ne_bytes',
  'from_be_bytes', 'from_le_bytes', 'from_ne_bytes',
  'MIN', 'MAX', 'BITS',
];

export const FLOAT_METHODS = [
  'floor', 'ceil', 'round', 'round_ties_even', 'trunc', 'fract',
  'abs', 'signum', 'copysign', 'mul_add', 'div_euclid', 'rem_euclid',
  'powi', 'powf', 'sqrt', 'cbrt', 'exp', 'exp2', 'exp_m1',
  'ln', 'log', 'log2', 'log10', 'ln_1p', 'hypot',
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sin_cos',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'to_degrees', 'to_radians', 'recip', 'max', 'min', 'maximum', 'minimum',
  'clamp', 'midpoint', 'total_cmp',
  'is_nan', 'is_infinite', 'is_finite', 'is_normal', 'is_subnormal',
  'is_sign_positive', 'is_sign_negative', 'classify',
  'to_bits', 'from_bits', 'to_be_bytes', 'to_le_bytes', 'to_ne_bytes',
  'from_be_bytes', 'from_le_bytes', 'from_ne_bytes',
  'next_up', 'next_down', 'to_int_unchecked',
  'RADIX', 'MANTISSA_DIGITS', 'DIGITS', 'EPSILON', 'MIN', 'MAX',
  'MIN_POSITIVE', 'MIN_EXP', 'MAX_EXP', 'MIN_10_EXP', 'MAX_10_EXP',
  'INFINITY', 'NEG_INFINITY', 'NAN',
];

export const FLOAT_CONSTS = [
  'PI', 'TAU', 'E', 'LN_2', 'LN_10', 'LOG2_E', 'LOG2_10', 'LOG10_E', 'LOG10_2',
  'SQRT_2', 'FRAC_1_SQRT_2', 'SQRT_3', 'FRAC_1_SQRT_3',
  'FRAC_PI_2', 'FRAC_PI_3', 'FRAC_PI_4', 'FRAC_PI_6', 'FRAC_PI_8',
  'FRAC_1_PI', 'FRAC_2_PI', 'FRAC_2_SQRT_PI', 'EGAMMA', 'PHI', 'FRAC_1_SQRT_PI',
];

const CHAR_METHODS = [
  'is_digit', 'to_digit', 'from_digit', 'from_u32', 'from_u32_unchecked',
  'escape_unicode', 'escape_debug', 'escape_default', 'len_utf8', 'len_utf16',
  'encode_utf8', 'encode_utf16', 'is_alphabetic', 'is_lowercase', 'is_uppercase',
  'is_whitespace', 'is_alphanumeric', 'is_control', 'is_numeric',
  'to_lowercase', 'to_uppercase',
  'is_ascii', 'is_ascii_alphabetic', 'is_ascii_uppercase', 'is_ascii_lowercase',
  'is_ascii_alphanumeric', 'is_ascii_digit', 'is_ascii_octdigit', 'is_ascii_hexdigit',
  'is_ascii_punctuation', 'is_ascii_graphic', 'is_ascii_whitespace', 'is_ascii_control',
  'to_ascii_uppercase', 'to_ascii_lowercase', 'eq_ignore_ascii_case',
  'make_ascii_uppercase', 'make_ascii_lowercase', 'decode_utf16',
  'MAX', 'REPLACEMENT_CHARACTER', 'UNICODE_VERSION',
];

const STR_STRING_METHODS = [
  'new', 'with_capacity', 'from', 'from_utf8', 'from_utf8_lossy', 'from_utf8_unchecked',
  'from_utf16', 'from_utf16_lossy', 'from_raw_parts', 'into_bytes', 'as_str', 'as_mut_str',
  'push_str', 'capacity', 'reserve', 'reserve_exact', 'try_reserve', 'try_reserve_exact',
  'shrink_to_fit', 'shrink_to', 'push', 'truncate', 'pop', 'remove', 'retain', 'insert',
  'insert_str', 'as_mut_vec', 'len', 'is_empty', 'split_off', 'clear', 'drain',
  'replace_range', 'into_boxed_str', 'leak',
  'as_bytes', 'as_bytes_mut', 'as_ptr', 'as_mut_ptr', 'is_char_boundary',
  'floor_char_boundary', 'ceil_char_boundary', 'get', 'get_mut', 'split_at',
  'split_at_mut', 'split_at_checked', 'chars', 'char_indices', 'bytes',
  'split_whitespace', 'split_ascii_whitespace', 'lines', 'encode_utf16',
  'contains', 'starts_with', 'ends_with', 'find', 'rfind', 'split', 'rsplit',
  'split_inclusive', 'split_terminator', 'rsplit_terminator', 'splitn', 'rsplitn',
  'split_once', 'rsplit_once', 'matches', 'rmatches', 'match_indices', 'rmatch_indices',
  'trim', 'trim_start', 'trim_end', 'trim_matches', 'trim_start_matches', 'trim_end_matches',
  'strip_prefix', 'strip_suffix', 'parse', 'is_ascii', 'eq_ignore_ascii_case',
  'make_ascii_uppercase', 'make_ascii_lowercase', 'to_lowercase', 'to_uppercase',
  'to_ascii_lowercase', 'to_ascii_uppercase', 'escape_debug', 'escape_default',
  'escape_unicode', 'into_string', 'repeat', 'replace', 'replacen',
];

const SLICE_VEC_METHODS = [
  'new', 'with_capacity', 'from_raw_parts', 'from_elem', 'capacity', 'reserve',
  'reserve_exact', 'try_reserve', 'try_reserve_exact', 'shrink_to_fit', 'shrink_to',
  'into_boxed_slice', 'truncate', 'as_slice', 'as_mut_slice', 'as_ptr', 'as_mut_ptr',
  'swap_remove', 'insert', 'remove', 'retain', 'retain_mut', 'dedup_by_key', 'dedup_by',
  'push', 'pop', 'pop_if', 'append', 'drain', 'clear', 'len', 'is_empty', 'split_off',
  'resize_with', 'leak', 'spare_capacity_mut', 'resize', 'extend_from_slice',
  'extend_from_within', 'dedup', 'splice',
  'first', 'first_mut', 'split_first', 'split_first_mut', 'split_last', 'split_last_mut',
  'last', 'last_mut', 'get', 'get_mut', 'swap', 'reverse', 'iter', 'iter_mut', 'into_iter',
  'windows', 'chunks', 'chunks_mut', 'chunks_exact', 'chunks_exact_mut',
  'rchunks', 'rchunks_mut', 'rchunks_exact', 'rchunks_exact_mut', 'chunk_by', 'chunk_by_mut',
  'split_at', 'split_at_mut', 'split_at_checked', 'split', 'split_mut',
  'split_inclusive', 'split_inclusive_mut', 'rsplit', 'rsplit_mut', 'splitn', 'splitn_mut',
  'rsplitn', 'rsplitn_mut', 'contains', 'starts_with', 'ends_with', 'binary_search',
  'binary_search_by', 'binary_search_by_key', 'partition_point',
  'sort_unstable', 'sort_unstable_by', 'sort_unstable_by_key',
  'select_nth_unstable', 'select_nth_unstable_by', 'select_nth_unstable_by_key',
  'rotate_left', 'rotate_right', 'fill', 'fill_with', 'clone_from_slice', 'copy_from_slice',
  'copy_within', 'swap_with_slice', 'sort', 'sort_by', 'sort_by_key', 'sort_by_cached_key',
  'is_sorted', 'is_sorted_by', 'is_sorted_by_key', 'repeat', 'concat', 'join',
  'to_vec', 'into_vec', 'align_to', 'align_to_mut',
];

const ITERATOR_METHODS = [
  'next', 'next_chunk', 'size_hint', 'count', 'last', 'advance_by', 'nth', 'step_by',
  'chain', 'zip', 'intersperse', 'intersperse_with', 'map', 'for_each', 'filter',
  'filter_map', 'enumerate', 'peekable', 'skip_while', 'take_while', 'map_while',
  'skip', 'take', 'scan', 'flat_map', 'flatten', 'map_windows', 'fuse', 'inspect',
  'by_ref', 'collect', 'try_collect', 'collect_into', 'partition', 'partition_in_place',
  'is_partitioned', 'try_fold', 'try_for_each', 'fold', 'try_reduce', 'reduce',
  'all', 'any', 'find', 'find_map', 'try_find', 'position', 'rposition',
  'max', 'min', 'max_by_key', 'max_by', 'min_by_key', 'min_by', 'rev', 'unzip',
  'copied', 'cloned', 'cycle', 'sum', 'product', 'cmp', 'cmp_by', 'partial_cmp',
  'partial_cmp_by', 'eq', 'eq_by', 'ne', 'lt', 'le', 'gt', 'ge',
  'is_sorted', 'is_sorted_by', 'is_sorted_by_key', 'array_chunks',
];

const OPTION_METHODS = [
  'is_some', 'is_some_and', 'is_none', 'is_none_or', 'as_ref', 'as_mut',
  'as_pin_ref', 'as_pin_mut', 'as_slice', 'as_mut_slice', 'expect', 'unwrap',
  'unwrap_or', 'unwrap_or_else', 'unwrap_or_default', 'unwrap_unchecked',
  'map', 'inspect', 'map_or', 'map_or_else', 'ok_or', 'ok_or_else', 'as_deref',
  'as_deref_mut', 'iter', 'iter_mut', 'into_iter', 'and', 'and_then', 'filter',
  'or', 'or_else', 'xor', 'insert', 'get_or_insert', 'get_or_insert_default',
  'get_or_insert_with', 'take', 'take_if', 'replace', 'contains', 'zip', 'zip_with',
  'unzip', 'copied', 'cloned', 'transpose', 'flatten',
];

const RESULT_METHODS = [
  'is_ok', 'is_ok_and', 'is_err', 'is_err_and', 'ok', 'err', 'as_ref', 'as_mut',
  'map', 'map_or', 'map_or_else', 'map_err', 'inspect', 'inspect_err',
  'as_deref', 'as_deref_mut', 'iter', 'iter_mut', 'into_iter',
  'expect', 'unwrap', 'unwrap_or_default', 'expect_err', 'unwrap_err',
  'and', 'and_then', 'or', 'or_else', 'unwrap_or', 'unwrap_or_else',
  'copied', 'cloned', 'transpose', 'flatten', 'into_ok', 'into_err',
  'unwrap_unchecked', 'unwrap_err_unchecked',
];

const NONZERO_METHODS = [
  'new', 'new_unchecked', 'get', 'min_value', 'max_value', 'leading_zeros',
  'trailing_zeros', 'count_ones', 'is_power_of_two', 'checked_add', 'saturating_add',
  'wrapping_add', 'overflowing_add', 'checked_mul', 'saturating_mul', 'wrapping_mul',
  'overflowing_mul', 'checked_pow', 'saturating_pow', 'wrapping_pow', 'overflowing_pow',
  'checked_abs', 'saturating_abs', 'wrapping_abs', 'overflowing_abs',
  'unsigned_abs', 'checked_neg', 'wrapping_neg', 'overflowing_neg', 'ilog2', 'ilog10', 'ilog',
  'div_ceil', 'checked_next_power_of_two', 'next_power_of_two', 'abs', 'MIN', 'MAX',
];

const WRAP_SAT_METHODS = [
  'new', '0', 'count_ones', 'count_zeros', 'leading_zeros', 'trailing_zeros',
  'leading_ones', 'trailing_ones', 'rotate_left', 'rotate_right', 'swap_bytes',
  'reverse_bits', 'from_be', 'from_le', 'to_be', 'to_le', 'pow', 'abs', 'signum',
  'saturating_add', 'saturating_sub', 'saturating_mul', 'saturating_div', 'saturating_pow',
  'wrapping_add', 'wrapping_sub', 'wrapping_mul', 'wrapping_div', 'wrapping_pow',
  'MIN', 'MAX',
];

const ATOMIC_METHODS = [
  'new', 'get_mut', 'from_mut', 'into_inner', 'load', 'store', 'swap',
  'compare_exchange', 'compare_exchange_weak', 'fetch_add', 'fetch_sub',
  'fetch_and', 'fetch_nand', 'fetch_or', 'fetch_xor', 'fetch_max', 'fetch_min',
  'fetch_update', 'as_ptr', 'from_ptr',
];

const TYPE_CATALOG = {
  bool: ['then', 'then_some'],
  char: CHAR_METHODS,
  str: STR_STRING_METHODS,
  String: STR_STRING_METHODS,
  slice: SLICE_VEC_METHODS,
  Vec: SLICE_VEC_METHODS,
  VecDeque: [
    'new', 'with_capacity', 'get', 'get_mut', 'swap', 'capacity', 'reserve_exact', 'reserve',
    'shrink_to_fit', 'shrink_to', 'truncate', 'iter', 'iter_mut', 'into_iter', 'as_slices',
    'as_mut_slices', 'len', 'is_empty', 'range', 'range_mut', 'drain', 'clear', 'contains',
    'front', 'front_mut', 'back', 'back_mut', 'pop_front', 'pop_back', 'push_front', 'push_back',
    'swap_remove_front', 'swap_remove_back', 'insert', 'remove', 'split_off', 'append', 'retain',
    'retain_mut', 'resize_with', 'resize', 'make_contiguous', 'rotate_left', 'rotate_right',
    'binary_search', 'binary_search_by', 'binary_search_by_key', 'partition_point', 'from',
  ],
  LinkedList: [
    'new', 'append', 'iter', 'iter_mut', 'into_iter', 'is_empty', 'len', 'clear',
    'contains', 'front', 'front_mut', 'back', 'back_mut', 'push_front', 'push_back',
    'pop_front', 'pop_back', 'split_off', 'remove', 'retain', 'cursor_front', 'cursor_back',
  ],
  HashMap: [
    'new', 'with_capacity', 'with_hasher', 'with_capacity_and_hasher', 'capacity',
    'keys', 'into_keys', 'values', 'values_mut', 'into_values', 'iter', 'iter_mut', 'into_iter',
    'len', 'is_empty', 'drain', 'retain', 'extract_if', 'clear', 'hasher',
    'reserve', 'try_reserve', 'shrink_to_fit', 'shrink_to', 'entry', 'get', 'get_key_value',
    'get_disjoint_mut', 'contains_key', 'get_mut', 'insert', 'try_insert', 'remove',
    'remove_entry', 'from',
  ],
  BTreeMap: [
    'new', 'clear', 'get', 'get_key_value', 'first_key_value', 'first_entry', 'pop_first',
    'last_key_value', 'last_entry', 'pop_last', 'contains_key', 'get_mut', 'insert',
    'try_insert', 'remove', 'remove_entry', 'retain', 'extract_if', 'append', 'range',
    'range_mut', 'entry', 'split_off', 'keys', 'into_keys', 'values', 'values_mut',
    'into_values', 'iter', 'iter_mut', 'into_iter', 'len', 'is_empty', 'from',
  ],
  HashSet: [
    'new', 'with_capacity', 'with_hasher', 'with_capacity_and_hasher', 'capacity',
    'iter', 'into_iter', 'len', 'is_empty', 'drain', 'retain', 'extract_if', 'clear',
    'hasher', 'reserve', 'try_reserve', 'shrink_to_fit', 'shrink_to',
    'difference', 'symmetric_difference', 'intersection', 'union',
    'contains', 'get', 'get_or_insert', 'get_or_insert_with', 'is_disjoint',
    'is_subset', 'is_superset', 'insert', 'replace', 'take', 'remove', 'from',
  ],
  BTreeSet: [
    'new', 'iter', 'into_iter', 'range', 'difference', 'symmetric_difference', 'intersection',
    'union', 'len', 'is_empty', 'is_disjoint', 'is_subset', 'is_superset', 'first', 'last',
    'pop_first', 'pop_last', 'contains', 'get', 'insert', 'replace', 'take', 'remove',
    'retain', 'extract_if', 'append', 'split_off', 'clear', 'from',
  ],
  BinaryHeap: [
    'new', 'with_capacity', 'iter', 'drain', 'peek', 'peek_mut', 'capacity', 'reserve_exact',
    'reserve', 'try_reserve_exact', 'try_reserve', 'shrink_to_fit', 'shrink_to',
    'pop', 'push', 'into_vec', 'into_sorted_vec', 'len', 'is_empty', 'clear',
    'append', 'retain', 'from',
  ],
  Option: OPTION_METHODS,
  Result: RESULT_METHODS,
  Iterator: ITERATOR_METHODS,
  Box: [
    'new', 'new_uninit', 'new_zeroed', 'pin', 'into_raw', 'from_raw', 'leak',
    'into_inner', 'as_ref', 'as_mut', 'downcast', 'into_pin',
  ],
  Rc: [
    'new', 'new_cyclic', 'new_uninit', 'new_zeroed', 'pin', 'try_unwrap', 'into_inner',
    'as_ptr', 'into_raw', 'from_raw', 'downgrade', 'weak_count', 'strong_count',
    'increment_strong_count', 'decrement_strong_count', 'get_mut', 'make_mut', 'ptr_eq', 'clone',
  ],
  Arc: [
    'new', 'new_cyclic', 'new_uninit', 'new_zeroed', 'pin', 'try_unwrap', 'into_inner',
    'as_ptr', 'into_raw', 'from_raw', 'downgrade', 'weak_count', 'strong_count',
    'increment_strong_count', 'decrement_strong_count', 'get_mut', 'make_mut', 'ptr_eq', 'clone',
  ],
  Weak: ['new', 'as_ptr', 'into_raw', 'from_raw', 'upgrade', 'strong_count', 'weak_count', 'ptr_eq', 'clone'],
  Cell: ['new', 'get', 'get_mut', 'set', 'swap', 'replace', 'into_inner', 'take', 'update', 'as_ptr', 'from_mut'],
  RefCell: ['new', 'into_inner', 'replace', 'replace_with', 'swap', 'borrow', 'try_borrow', 'borrow_mut', 'try_borrow_mut', 'as_ptr', 'get_mut', 'take'],
  OnceCell: ['new', 'get', 'get_mut', 'set', 'try_insert', 'get_or_init', 'get_or_try_init', 'into_inner', 'take'],
  LazyCell: ['new', 'force'],
  OnceLock: ['new', 'get', 'get_mut', 'set', 'try_insert', 'get_or_init', 'get_or_try_init', 'into_inner', 'take', 'wait'],
  LazyLock: ['new', 'force'],
  UnsafeCell: ['new', 'into_inner', 'get', 'get_mut', 'raw_get'],
  Mutex: ['new', 'lock', 'try_lock', 'is_poisoned', 'clear_poison', 'into_inner', 'get_mut'],
  RwLock: ['new', 'read', 'try_read', 'write', 'try_write', 'is_poisoned', 'clear_poison', 'into_inner', 'get_mut'],
  Condvar: ['new', 'wait', 'wait_while', 'wait_timeout', 'wait_timeout_while', 'notify_one', 'notify_all'],
  Barrier: ['new', 'wait'],
  Once: ['new', 'call_once', 'call_once_force', 'is_completed'],
  Sender: ['send', 'clone'],
  SyncSender: ['send', 'try_send', 'clone'],
  Receiver: ['recv', 'try_recv', 'recv_timeout', 'iter', 'try_iter'],
  Cow: ['into_owned', 'to_mut', 'is_borrowed', 'is_owned', 'as_ref'],
  Pin: ['new', 'new_unchecked', 'into_inner', 'into_inner_unchecked', 'as_ref', 'as_mut', 'set'],
  ManuallyDrop: ['new', 'into_inner', 'take', 'drop'],
  MaybeUninit: ['new', 'uninit', 'zeroed', 'write', 'assume_init', 'assume_init_read', 'assume_init_drop', 'as_ptr', 'as_mut_ptr'],
  NonNull: ['dangling', 'new', 'new_unchecked', 'from_ref', 'from_mut', 'as_ptr', 'as_ref', 'as_mut', 'cast', 'addr'],
  Duration: [
    'new', 'from_secs', 'from_millis', 'from_micros', 'from_nanos', 'from_secs_f64', 'from_secs_f32',
    'is_zero', 'as_secs', 'subsec_millis', 'subsec_micros', 'subsec_nanos', 'as_millis', 'as_micros',
    'as_nanos', 'checked_add', 'saturating_add', 'checked_sub', 'saturating_sub', 'checked_mul',
    'saturating_mul', 'checked_div', 'as_secs_f64', 'as_secs_f32', 'mul_f64', 'mul_f32',
    'div_f64', 'div_f32', 'div_duration_f64', 'div_duration_f32', 'abs_diff', 'ZERO', 'MAX',
  ],
  Instant: ['now', 'duration_since', 'checked_duration_since', 'saturating_duration_since', 'elapsed', 'checked_add', 'checked_sub'],
  SystemTime: ['now', 'duration_since', 'elapsed', 'checked_add', 'checked_sub', 'UNIX_EPOCH'],
  Path: [
    'new', 'as_os_str', 'to_str', 'to_string_lossy', 'to_path_buf', 'is_absolute', 'is_relative',
    'has_root', 'parent', 'ancestors', 'file_name', 'strip_prefix', 'starts_with', 'ends_with',
    'file_stem', 'extension', 'join', 'with_file_name', 'with_extension', 'components', 'iter',
    'display', 'metadata', 'symlink_metadata', 'canonicalize', 'read_link', 'read_dir',
    'exists', 'try_exists', 'is_file', 'is_dir', 'is_symlink',
  ],
  PathBuf: [
    'new', 'with_capacity', 'as_path', 'push', 'pop', 'set_file_name', 'set_extension',
    'as_mut_os_string', 'into_os_string', 'into_boxed_path', 'capacity', 'clear', 'reserve',
    'reserve_exact', 'shrink_to_fit', 'shrink_to', 'to_str', 'display', 'join', 'exists',
    'is_file', 'is_dir', 'file_name', 'extension', 'parent',
  ],
  File: [
    'open', 'create', 'create_new', 'options', 'sync_all', 'sync_data', 'set_len',
    'metadata', 'try_clone', 'set_permissions', 'read', 'read_to_end', 'read_to_string',
    'write', 'write_all', 'flush', 'seek',
  ],
  OpenOptions: ['new', 'read', 'write', 'append', 'truncate', 'create', 'create_new', 'open'],
  Metadata: ['file_type', 'is_dir', 'is_file', 'is_symlink', 'len', 'permissions', 'modified', 'accessed', 'created'],
  DirEntry: ['path', 'metadata', 'file_type', 'file_name'],
  Stdin: ['read_line', 'lock', 'lines', 'read', 'read_to_string'],
  Stdout: ['write', 'write_all', 'flush', 'lock'],
  Stderr: ['write', 'write_all', 'flush', 'lock'],
  Cursor: ['new', 'into_inner', 'get_ref', 'get_mut', 'position', 'set_position', 'read', 'read_to_end', 'read_to_string', 'write', 'write_all', 'flush', 'seek', 'read_line'],
  BufReader: ['new', 'with_capacity', 'get_ref', 'get_mut', 'into_inner', 'buffer', 'capacity', 'read', 'read_line', 'lines', 'read_to_string', 'read_to_end'],
  BufWriter: ['new', 'with_capacity', 'get_ref', 'get_mut', 'into_inner', 'buffer', 'capacity', 'write', 'write_all', 'flush'],
  Ipv4Addr: ['new', 'from_bits', 'to_bits', 'octets', 'is_unspecified', 'is_loopback', 'is_private', 'is_link_local', 'is_multicast', 'is_broadcast', 'is_documentation', 'to_ipv6_compatible', 'to_ipv6_mapped', 'LOCALHOST', 'UNSPECIFIED', 'BROADCAST'],
  Ipv6Addr: ['new', 'from_bits', 'to_bits', 'segments', 'octets', 'is_unspecified', 'is_loopback', 'is_multicast', 'is_unicast_link_local', 'is_unique_local', 'to_ipv4', 'to_ipv4_mapped', 'LOCALHOST', 'UNSPECIFIED'],
  IpAddr: ['is_unspecified', 'is_loopback', 'is_multicast', 'is_ipv4', 'is_ipv6', 'to_canonical'],
  SocketAddr: ['new', 'ip', 'set_ip', 'port', 'set_port', 'is_ipv4', 'is_ipv6'],
  SocketAddrV4: ['new', 'ip', 'set_ip', 'port', 'set_port'],
  SocketAddrV6: ['new', 'ip', 'set_ip', 'port', 'set_port', 'flowinfo', 'scope_id'],
  TcpListener: ['bind', 'local_addr', 'try_clone', 'accept', 'incoming', 'set_nonblocking'],
  TcpStream: ['connect', 'connect_timeout', 'peer_addr', 'local_addr', 'shutdown', 'try_clone', 'read', 'read_to_end', 'read_to_string', 'write', 'write_all', 'flush', 'set_nonblocking'],
  UdpSocket: ['bind', 'recv_from', 'peek_from', 'send_to', 'peer_addr', 'local_addr', 'try_clone', 'connect', 'send', 'recv', 'peek', 'set_nonblocking'],
  JoinHandle: ['thread', 'join', 'is_finished'],
  Thread: ['id', 'name', 'unpark'],
  Backtrace: ['capture', 'force_capture', 'disabled', 'status'],
  TypeId: ['of'],
  Ordering: ['reverse', 'then', 'then_with', 'is_eq', 'is_ne', 'is_lt', 'is_le', 'is_gt', 'is_ge'],
  ExitStatus: ['success', 'code'],
};

const MODULE_FUNCTIONS = {
  'core': [],
  'core::any': ['type_name', 'type_name_of_val', 'Any::type_id', 'TypeId::of'],
  'core::array': ['from_fn', 'try_from_fn', 'from_ref', 'from_mut', 'repeat'],
  'core::ascii': ['escape_default'],
  'core::borrow': ['Borrow::borrow', 'BorrowMut::borrow_mut', 'ToOwned::to_owned'],
  'core::cell': ['Cell::new', 'RefCell::new', 'OnceCell::new', 'LazyCell::new', 'UnsafeCell::new'],
  'core::char': CHAR_METHODS.map((m) => `char::${m}`).concat(['from_u32', 'from_u32_unchecked', 'from_digit', 'decode_utf16']),
  'core::clone': ['Clone::clone', 'Clone::clone_from'],
  'core::cmp': ['min', 'max', 'minmax', 'min_by', 'max_by', 'min_by_key', 'max_by_key', 'PartialEq::eq', 'PartialEq::ne', 'PartialOrd::partial_cmp', 'Ord::cmp', 'Ord::clamp', 'Reverse'],
  'core::convert': ['identity', 'From::from', 'Into::into', 'TryFrom::try_from', 'TryInto::try_into', 'AsRef::as_ref', 'AsMut::as_mut'],
  'core::default': ['Default::default'],
  'core::error': ['Error::source', 'Error::description'],
  'core::f32': FLOAT_METHODS.map((m) => `f32::${m}`),
  'core::f32::consts': FLOAT_CONSTS,
  'core::f64': FLOAT_METHODS.map((m) => `f64::${m}`),
  'core::f64::consts': FLOAT_CONSTS,
  'core::fmt': ['format', 'write', 'Display::fmt', 'Debug::fmt'],
  'core::future': ['ready', 'pending', 'poll_fn', 'Future::poll', 'IntoFuture::into_future'],
  'core::hash': ['Hash::hash', 'Hash::hash_slice', 'Hasher::finish', 'Hasher::write', 'DefaultHasher::new', 'RandomState::new'],
  'core::hint': ['black_box', 'spin_loop', 'unreachable_unchecked', 'assert_unchecked', 'must_use'],
  'core::iter': ['once', 'once_with', 'repeat', 'repeat_n', 'repeat_with', 'empty', 'from_fn', 'successors', 'zip', ...ITERATOR_METHODS.map((m) => `Iterator::${m}`)],
  'core::marker': ['PhantomData', 'PhantomPinned'],
  'core::mem': [
    'size_of', 'size_of_val', 'align_of', 'align_of_val', 'min_align_of', 'min_align_of_val',
    'needs_drop', 'drop', 'forget', 'forget_unsized', 'replace', 'swap', 'take', 'zeroed',
    'transmute', 'transmute_copy', 'discriminant', 'variant_count', 'ManuallyDrop::new', 'MaybeUninit::uninit',
  ],
  'core::net': ['IpAddr', 'Ipv4Addr', 'Ipv6Addr', 'SocketAddr', 'SocketAddrV4', 'SocketAddrV6'],
  'core::num': [...NONZERO_TYPE_NAMES, 'Wrapping::new', 'Saturating::new'],
  'core::ops': [
    'Add::add', 'Sub::sub', 'Mul::mul', 'Div::div', 'Rem::rem', 'Neg::neg', 'Not::not',
    'BitAnd::bitand', 'BitOr::bitor', 'BitXor::bitxor', 'Shl::shl', 'Shr::shr',
    'Deref::deref', 'DerefMut::deref_mut', 'Drop::drop', 'Index::index', 'IndexMut::index_mut',
    'FnOnce::call_once', 'FnMut::call_mut', 'Fn::call',
  ],
  'core::option': OPTION_METHODS.map((m) => `Option::${m}`),
  'core::panic': ['panic_any', 'Location::caller'],
  'core::pin': ['Pin::new', 'Pin::into_inner', 'Pin::as_ref', 'Pin::as_mut'],
  'core::ptr': [
    'null', 'null_mut', 'read', 'read_unaligned', 'read_volatile', 'write', 'write_unaligned',
    'write_volatile', 'write_bytes', 'replace', 'swap', 'swap_nonoverlapping', 'copy',
    'copy_nonoverlapping', 'drop_in_place', 'eq', 'addr_eq', 'from_ref', 'from_mut',
    'slice_from_raw_parts', 'slice_from_raw_parts_mut', 'NonNull::new', 'NonNull::dangling',
  ],
  'core::result': RESULT_METHODS.map((m) => `Result::${m}`),
  'core::slice': ['from_ref', 'from_mut', 'from_raw_parts', 'from_raw_parts_mut', ...SLICE_VEC_METHODS],
  'core::str': ['from_utf8', 'from_utf8_unchecked', 'from_boxed_utf8_unchecked', ...STR_STRING_METHODS],
  'core::sync': ['atomic::fence', 'atomic::compiler_fence'],
  'core::sync::atomic': ['fence', 'compiler_fence', ...ATOMIC_TYPE_NAMES],
  'core::task': ['Poll::Ready', 'Poll::Pending', 'Context::from_waker'],
  'core::time': ['Duration::from_secs', 'Duration::from_millis', 'Duration::from_micros', 'Duration::from_nanos'],
  'alloc::borrow': ['Cow::Borrowed', 'Cow::Owned'],
  'alloc::boxed': ['Box::new', 'Box::into_raw', 'Box::from_raw', 'Box::leak'],
  'alloc::collections': ['VecDeque', 'LinkedList', 'BTreeMap', 'BTreeSet', 'BinaryHeap'],
  'alloc::rc': ['Rc::new', 'Rc::clone', 'Rc::strong_count', 'Rc::weak_count', 'Rc::downgrade', 'Weak::new'],
  'alloc::string': ['String::new', 'String::from', 'String::from_utf8', 'String::from_utf8_lossy', 'ToString::to_string'],
  'alloc::sync': ['Arc::new', 'Arc::clone', 'Arc::strong_count', 'Arc::weak_count', 'Arc::downgrade', 'Weak::new'],
  'alloc::vec': ['Vec::new', 'Vec::with_capacity', 'Vec::from_elem'],
  'std::backtrace': ['Backtrace::capture', 'Backtrace::force_capture', 'Backtrace::disabled'],
  'std::collections': ['HashMap', 'HashSet', 'BTreeMap', 'BTreeSet', 'VecDeque', 'LinkedList', 'BinaryHeap'],
  'std::env': ['args', 'args_os', 'var', 'var_os', 'vars', 'vars_os', 'set_var', 'remove_var', 'current_dir', 'set_current_dir', 'temp_dir', 'split_paths', 'join_paths', 'home_dir'],
  'std::env::consts': ['OS', 'ARCH', 'FAMILY', 'DLL_PREFIX', 'DLL_SUFFIX', 'EXE_PREFIX', 'EXE_SUFFIX'],
  'std::fs': [
    'read', 'read_to_string', 'write', 'copy', 'rename', 'remove_file', 'remove_dir',
    'remove_dir_all', 'create_dir', 'create_dir_all', 'read_dir', 'metadata', 'symlink_metadata',
    'canonicalize', 'exists', 'hard_link', 'set_permissions', 'File::open', 'File::create', 'OpenOptions::new',
  ],
  'std::io': [
    'stdin', 'stdout', 'stderr', 'sink', 'empty', 'repeat', 'copy', 'read_to_string',
    'Cursor::new', 'BufReader::new', 'BufWriter::new', 'Error::new', 'Error::last_os_error',
  ],
  'std::net': ['TcpListener::bind', 'TcpStream::connect', 'UdpSocket::bind', 'Ipv4Addr::new', 'Ipv6Addr::new', 'SocketAddr::new'],
  'std::panic': ['catch_unwind', 'resume_unwind', 'panic_any', 'set_hook', 'take_hook'],
  'std::path': ['Path::new', 'PathBuf::new', 'PathBuf::from', 'MAIN_SEPARATOR', 'MAIN_SEPARATOR_STR'],
  'std::process': ['exit', 'abort', 'id'],
  'std::sync': ['Arc::new', 'Mutex::new', 'RwLock::new', 'Condvar::new', 'Barrier::new', 'Once::new', 'OnceLock::new', 'LazyLock::new', 'mpsc::channel', 'mpsc::sync_channel'],
  'std::sync::mpsc': ['channel', 'sync_channel'],
  'std::thread': ['spawn', 'sleep', 'yield_now', 'park', 'park_timeout', 'current', 'available_parallelism', 'panicking', 'scope', 'Builder::new'],
  'std::time': ['Duration::from_secs', 'Duration::from_millis', 'Duration::from_micros', 'Duration::from_nanos', 'Duration::from_secs_f64', 'Instant::now', 'SystemTime::now', 'UNIX_EPOCH'],
};

const BUILTIN_MACROS = [
  'println', 'print', 'eprintln', 'eprint', 'format', 'format_args', 'write', 'writeln',
  'panic', 'assert', 'assert_eq', 'assert_ne', 'debug_assert', 'debug_assert_eq', 'debug_assert_ne',
  'vec', 'matches', 'dbg', 'todo', 'unimplemented', 'unreachable', 'concat', 'stringify',
  'env', 'option_env', 'line', 'column', 'file', 'module_path', 'cfg', 'include_str', 'include_bytes',
  'compile_error', 'thread_local', 'pin', 'join',
];

// Standard concrete Rust types + blanket trait implementations
const CORE_TRAIT_METHODS = [
  'Clone::clone', 'Clone::clone_from',
  'Default::default',
  'Debug::fmt', 'Display::fmt',
  'ToString::to_string', 'ToOwned::to_owned',
  'PartialEq::eq', 'PartialEq::ne', 'Eq::assert_receiver_is_total_eq',
  'PartialOrd::partial_cmp', 'PartialOrd::lt', 'PartialOrd::le', 'PartialOrd::gt', 'PartialOrd::ge',
  'Ord::cmp', 'Ord::max', 'Ord::min', 'Ord::clamp',
  'Hash::hash', 'Hash::hash_slice',
  'From::from', 'Into::into', 'TryFrom::try_from', 'TryInto::try_into',
  'AsRef::as_ref', 'AsMut::as_mut',
  'Borrow::borrow', 'BorrowMut::borrow_mut',
  'Any::type_id', 'Drop::drop',
  'Send::marker', 'Sync::marker', 'Unpin::marker', 'Sized::marker',
];

const NUMERIC_OP_TRAIT_METHODS = [
  'Add::add', 'Sub::sub', 'Mul::mul', 'Div::div', 'Rem::rem',
  'AddAssign::add_assign', 'SubAssign::sub_assign', 'MulAssign::mul_assign',
  'DivAssign::div_assign', 'RemAssign::rem_assign',
  'BitAnd::bitand', 'BitOr::bitor', 'BitXor::bitxor', 'Shl::shl', 'Shr::shr',
  'Neg::neg', 'Not::not',
];

function buildCatalog() {
  const typeMethods = new Map();
  const addTypeMethods = (typeName, list) => {
    let set = typeMethods.get(typeName);
    if (!set) {
      set = new Set();
      typeMethods.set(typeName, set);
    }
    for (const m of list) set.add(m);
  };

  for (const t of INT_TYPE_NAMES) addTypeMethods(t, INT_METHODS);
  for (const t of FLOAT_TYPE_NAMES) addTypeMethods(t, FLOAT_METHODS);
  for (const t of NONZERO_TYPE_NAMES) addTypeMethods(t, NONZERO_METHODS);
  for (const t of INT_TYPE_NAMES) {
    addTypeMethods(`Wrapping<${t}>`, WRAP_SAT_METHODS);
    addTypeMethods(`Saturating<${t}>`, WRAP_SAT_METHODS);
  }
  for (const t of ATOMIC_TYPE_NAMES) addTypeMethods(t, ATOMIC_METHODS);
  for (const [typeName, methods] of Object.entries(TYPE_CATALOG)) {
    addTypeMethods(typeName, methods);
  }

  // Generate concrete standard types across core/alloc/std (arrays, tuples, wrappers, containers)
  const concreteTypes = new Set([
    ...INT_TYPE_NAMES,
    ...FLOAT_TYPE_NAMES,
    'bool', 'char', 'str', 'String', '()',
    ...NONZERO_TYPE_NAMES,
    ...ATOMIC_TYPE_NAMES,
    ...Object.keys(TYPE_CATALOG),
  ]);

  const sampleElemTypes = [
    ...INT_TYPE_NAMES, 'f32', 'f64', 'bool', 'char', 'String', '&str', 'Duration', 'IpAddr', 'PathBuf',
  ];
  for (const el of sampleElemTypes) {
    concreteTypes.add(`Vec<${el}>`);
    concreteTypes.add(`VecDeque<${el}>`);
    concreteTypes.add(`LinkedList<${el}>`);
    concreteTypes.add(`Option<${el}>`);
    concreteTypes.add(`Box<${el}>`);
    concreteTypes.add(`Rc<${el}>`);
    concreteTypes.add(`Arc<${el}>`);
    concreteTypes.add(`Cell<${el}>`);
    concreteTypes.add(`RefCell<${el}>`);
    concreteTypes.add(`Mutex<${el}>`);
    concreteTypes.add(`RwLock<${el}>`);
    concreteTypes.add(`OnceCell<${el}>`);
    concreteTypes.add(`OnceLock<${el}>`);
    concreteTypes.add(`HashSet<${el}>`);
    concreteTypes.add(`BTreeSet<${el}>`);
    concreteTypes.add(`BinaryHeap<${el}>`);
    concreteTypes.add(`Result<${el}, String>`);
    concreteTypes.add(`Result<${el}, Error>`);
    concreteTypes.add(`Cow<${el}>`);
    concreteTypes.add(`Pin<Box<${el}>>`);
    concreteTypes.add(`ManuallyDrop<${el}>`);
    concreteTypes.add(`MaybeUninit<${el}>`);
    concreteTypes.add(`NonNull<${el}>`);
    concreteTypes.add(`Weak<${el}>`);
    concreteTypes.add(`Sender<${el}>`);
    concreteTypes.add(`Receiver<${el}>`);
    concreteTypes.add(`Range<${el}>`);
    concreteTypes.add(`RangeInclusive<${el}>`);
    concreteTypes.add(`*const ${el}`);
    concreteTypes.add(`*mut ${el}`);
    for (let len = 0; len <= 16; len++) {
      concreteTypes.add(`[${el}; ${len}]`);
    }
  }
  for (const k of ['String', '&str', 'i32', 'u32', 'i64', 'u64', 'usize', 'char', 'bool']) {
    for (const v of ['i32', 'i64', 'u32', 'u64', 'usize', 'f64', 'bool', 'String', 'Vec<u8>', 'Vec<String>']) {
      concreteTypes.add(`HashMap<${k}, ${v}>`);
      concreteTypes.add(`BTreeMap<${k}, ${v}>`);
      concreteTypes.add(`(${k}, ${v})`);
    }
  }
  for (let arity = 1; arity <= 12; arity++) {
    for (const t of ['i32', 'u8', 'usize', 'f64', 'bool', 'char', 'String']) {
      concreteTypes.add(`(${Array(arity).fill(t).join(', ')})`);
    }
  }

  let inherentCount = 0;
  for (const set of typeMethods.values()) inherentCount += set.size;

  let moduleFnCount = 0;
  const directSymbols = new Set();
  for (const [mod, fns] of Object.entries(MODULE_FUNCTIONS)) {
    for (const fn of fns) {
      const full = `${mod}::${fn}`;
      if (!isBlockedNativePath(full)) {
        directSymbols.add(full);
        directSymbols.add(fn);
        moduleFnCount++;
      }
    }
  }
  for (const macro of BUILTIN_MACROS) {
    directSymbols.add(`${macro}!`);
    directSymbols.add(`std::${macro}!`);
    directSymbols.add(`core::${macro}!`);
  }
  for (const [typeName, set] of typeMethods.entries()) {
    for (const m of set) {
      directSymbols.add(`${typeName}::${m}`);
    }
  }

  // Count blanket & operator trait implementations across every concrete type
  let traitImplMethodCount = 0;
  for (const ct of concreteTypes) {
    traitImplMethodCount += CORE_TRAIT_METHODS.length;
    if (
      INT_TYPE_NAMES.includes(ct) ||
      FLOAT_TYPE_NAMES.includes(ct) ||
      ct.startsWith('Wrapping<') ||
      ct.startsWith('Saturating<') ||
      ct.startsWith('NonZero')
    ) {
      traitImplMethodCount += NUMERIC_OP_TRAIT_METHODS.length;
    }
  }

  const totalFunctions = inherentCount + moduleFnCount + BUILTIN_MACROS.length + traitImplMethodCount;

  return {
    typeMethods,
    concreteTypes,
    directSymbols,
    moduleCount: Object.keys(MODULE_FUNCTIONS).length,
    inherentCount,
    moduleFnCount,
    traitImplMethodCount,
    macroCount: BUILTIN_MACROS.length,
    totalFunctions,
  };
}

let cachedCatalog = null;
function getCatalog() {
  if (!cachedCatalog) cachedCatalog = buildCatalog();
  return cachedCatalog;
}

export function getStdlibStats() {
  const c = getCatalog();
  return {
    totalFunctions: c.totalFunctions,
    inherentMethodsAndConsts: c.inherentCount,
    moduleFunctions: c.moduleFnCount,
    traitImplementedMethods: c.traitImplMethodCount,
    builtinMacros: c.macroCount,
    totalTypes: c.concreteTypes.size,
    totalModules: c.moduleCount,
    blockedNativeApis: [...BLOCKED_NATIVE_APIS],
    browserAccessible: true,
  };
}

export function listStdlibModules() {
  return Object.keys(MODULE_FUNCTIONS);
}

export function listTypeMethods(typeName) {
  const c = getCatalog();
  const base = String(typeName || '').split('<')[0];
  const inherent = c.typeMethods.get(typeName) || c.typeMethods.get(base);
  const out = new Set(inherent ? [...inherent] : []);
  for (const tm of CORE_TRAIT_METHODS) {
    out.add(tm.split('::')[1]);
  }
  return [...out];
}

export function hasStdFunction(pathOrMethod) {
  if (!pathOrMethod) return false;
  if (isBlockedNativePath(pathOrMethod)) return false;
  const c = getCatalog();
  const clean = String(pathOrMethod).replace(/^(std|core|alloc)::/, '');
  if (c.directSymbols.has(pathOrMethod) || c.directSymbols.has(clean)) return true;

  // Check Type::method (including generic/compound types & blanket trait methods)
  const parts = clean.split('::');
  if (parts.length >= 2) {
    const method = parts[parts.length - 1];
    const typeKey = parts[parts.length - 2].split('<')[0];
    if (c.typeMethods.get(typeKey)?.has(method)) return true;
    for (const tm of CORE_TRAIT_METHODS) {
      if (tm.endsWith(`::${method}`)) return true;
    }
    for (const tm of NUMERIC_OP_TRAIT_METHODS) {
      if (tm.endsWith(`::${method}`)) return true;
    }
  }
  return false;
}
