using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace PickupArrow.Core
{
    // Small strict JSON codec, so the game needs no downloaded JSON package.
    public static class Json
    {
        public static object Parse(string text) => new Reader(text).ReadDocument();
        public static string Stringify(object value)
        {
            var b = new StringBuilder(); Write(b, value); return b.ToString();
        }
        private static void Write(StringBuilder b, object value)
        {
            if (value == null) { b.Append("null"); return; }
            if (value is string s)
            {
                b.Append('"');
                foreach (char c in s)
                {
                    switch (c)
                    {
                        case '"': b.Append("\\\""); break;
                        case '\\': b.Append("\\\\"); break;
                        case '\n': b.Append("\\n"); break;
                        case '\r': b.Append("\\r"); break;
                        case '\t': b.Append("\\t"); break;
                        default: if (c < 32) b.Append("\\u" + ((int)c).ToString("x4")); else b.Append(c); break;
                    }
                }
                b.Append('"'); return;
            }
            if (value is bool boolean) { b.Append(boolean ? "true" : "false"); return; }
            if (value is IDictionary dict)
            {
                b.Append('{'); bool first = true;
                foreach (DictionaryEntry entry in dict)
                { if (!first) b.Append(','); first = false; Write(b, (string)entry.Key); b.Append(':'); Write(b, entry.Value); }
                b.Append('}'); return;
            }
            if (value is IEnumerable items)
            {
                b.Append('['); bool first = true;
                foreach (var item in items) { if (!first) b.Append(','); first = false; Write(b, item); }
                b.Append(']'); return;
            }
            if (value is IFormattable number)
            {
                string formatted = number.ToString(null, CultureInfo.InvariantCulture);
                if (formatted == "NaN" || formatted.Contains("Infinity")) throw new FormatException("Non-finite JSON number");
                b.Append(formatted); return;
            }
            throw new FormatException("Unsupported JSON value");
        }

        private sealed class Reader
        {
            private readonly string source;
            private int index, depth;
            public Reader(string source) { this.source = source ?? throw new FormatException("JSON is null"); }
            private char Peek => index < source.Length ? source[index] : '\0';
            private FormatException Error() => new FormatException("Invalid JSON at offset " + index);
            private void Space() { while (Peek == ' ' || Peek == '\t' || Peek == '\r' || Peek == '\n') index++; }
            private void Take(char c) { Space(); if (Peek != c) throw Error(); index++; }
            public object ReadDocument() { var value = Value(); Space(); if (index != source.Length) throw Error(); return value; }
            private object Value()
            {
                Space(); if (++depth > 64) throw Error();
                object value;
                switch (Peek)
                {
                    case '{': value = Object(); break;
                    case '[': value = Array(); break;
                    case '"': value = Text(); break;
                    case 't': Literal("true"); value = true; break;
                    case 'f': Literal("false"); value = false; break;
                    case 'n': Literal("null"); value = null; break;
                    default: value = Number(); break;
                }
                depth--; return value;
            }
            private void Literal(string literal)
            { foreach (char c in literal) { if (Peek != c) throw Error(); index++; } }
            private Dictionary<string, object> Object()
            {
                Take('{'); var result = new Dictionary<string, object>(); Space();
                if (Peek == '}') { index++; return result; }
                while (true)
                {
                    Space(); string key = Text(); Take(':');
                    if (result.ContainsKey(key)) throw Error();
                    result.Add(key, Value()); Space();
                    if (Peek == '}') { index++; return result; }
                    Take(',');
                }
            }
            private List<object> Array()
            {
                Take('['); var result = new List<object>(); Space();
                if (Peek == ']') { index++; return result; }
                while (true) { result.Add(Value()); Space(); if (Peek == ']') { index++; return result; } Take(','); }
            }
            private string Text()
            {
                Take('"'); var b = new StringBuilder();
                while (index < source.Length)
                {
                    char c = source[index++]; if (c == '"') return b.ToString();
                    if (c < 32) throw Error();
                    if (c != '\\') { b.Append(c); continue; }
                    if (index >= source.Length) throw Error();
                    c = source[index++];
                    switch (c)
                    {
                        case '"': case '\\': case '/': b.Append(c); break;
                        case 'b': b.Append('\b'); break;
                        case 'f': b.Append('\f'); break;
                        case 'n': b.Append('\n'); break;
                        case 'r': b.Append('\r'); break;
                        case 't': b.Append('\t'); break;
                        case 'u':
                            if (index + 4 > source.Length || !ushort.TryParse(source.Substring(index, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out ushort code)) throw Error();
                            b.Append((char)code); index += 4; break;
                        default: throw Error();
                    }
                }
                throw Error();
            }
            private bool Digit => Peek >= '0' && Peek <= '9';
            private double Number()
            {
                int start = index;
                if (Peek == '-') index++;
                if (Peek == '0') index++; else { if (!Digit) throw Error(); while (Digit) index++; }
                if (Peek == '.') { index++; if (!Digit) throw Error(); while (Digit) index++; }
                if (Peek == 'e' || Peek == 'E') { index++; if (Peek == '+' || Peek == '-') index++; if (!Digit) throw Error(); while (Digit) index++; }
                if (!double.TryParse(source.Substring(start, index - start), NumberStyles.Float, CultureInfo.InvariantCulture, out double value) || double.IsInfinity(value)) throw Error();
                return value;
            }
        }
    }
}
