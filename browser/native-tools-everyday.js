/* Local calculations, design helpers, and image editing tools. */
(() => {
  "use strict";

  const tools = window.PXBUDDY_EXTRA_TOOLS ||= {};
  const dayMilliseconds = 86_400_000;
  const numberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const fmt = (value) => Number(value.toPrecision(10)).toString();

  function report(message, output, fileName) {
    return fileName ? { message, output, fileName, fileText: output } : { message, output };
  }

  function decimal(text, name = "number") {
    if (!numberPattern.test(text || "")) throw new Error("Enter a valid " + name + ".");
    const value = Number(text);
    const magnitude = Math.abs(value);
    if (!Number.isFinite(value) || magnitude > 1e30 || (magnitude > 0 && magnitude < 1e-100)) {
      throw new Error(name + " is outside the supported range.");
    }
    return value;
  }

  function values(text, min = 1, max = 10000) {
    const parts = text.trim().split(/[\s,;]+/).filter(Boolean);
    if (parts.length < min || parts.length > max) {
      const expectation = min === max ? "exactly " + min : "between " + min + " and " + max;
      throw new Error("Enter " + expectation + " numbers separated by spaces or commas.");
    }
    return parts.map((part) => decimal(part));
  }

  function pairs(text, min = 1) {
    const lines = text.trim().split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < min || lines.length > 10000) throw new Error("Enter " + min + "–10,000 pairs, one per line.");
    return lines.map((line) => values(line.replace("|", ","), 2, 2));
  }

  function options(text) {
    return Object.fromEntries(Array.from(text.matchAll(/\b([a-z][a-z0-9-]*)\s*=\s*([^,\s;]+)/gi), ([, key, value]) => [key.toLowerCase(), value]));
  }

  function readNumber(fields, name, minimum, maximum, fallback) {
    const raw = fields[name];
    const value = raw === undefined && fallback !== undefined ? fallback : decimal(raw, name + " value");
    if (value < minimum || value > maximum) throw new Error(name + " must be between " + minimum + " and " + maximum + ".");
    return value;
  }

  function whole(fields, name, minimum, maximum, fallback) {
    const value = readNumber(fields, name, minimum, maximum, fallback);
    if (!Number.isInteger(value)) throw new Error(name + " must be a whole number.");
    return value;
  }

  function isoDate(text) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text || "")) throw new Error("Enter a date in YYYY-MM-DD format.");
    const result = new Date(text + "T00:00:00Z");
    if (!Number.isFinite(result.getTime()) || result.toISOString().slice(0, 10) !== text) throw new Error("Enter a date that exists on the calendar.");
    return result;
  }

  function sum(items) {
    return items.reduce((total, value) => total + value, 0);
  }

  function mean(items) {
    return sum(items) / items.length;
  }

  function ceilCount(value) {
    // Whole counts can land just above an integer after decimal arithmetic.
    return Math.ceil(value - Number.EPSILON * value);
  }

  function percentile(sorted, fraction) {
    const index = (sorted.length - 1) * fraction;
    const start = Math.floor(index);
    return sorted[start] + (sorted[Math.ceil(index)] - sorted[start]) * (index - start);
  }

  function moments(samples) {
    const xMean = mean(samples.map(([x]) => x));
    const yMean = mean(samples.map(([, y]) => y));
    let xx = 0;
    let yy = 0;
    let xy = 0;
    for (const [x, y] of samples) {
      xx += (x - xMean) ** 2;
      yy += (y - yMean) ** 2;
      xy += (x - xMean) * (y - yMean);
    }
    return { xMean, yMean, xx, yy, xy };
  }

  function rank(items) {
    const sorted = items.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
    const result = [];
    for (let start = 0; start < sorted.length;) {
      let end = start + 1;
      while (end < sorted.length && sorted[end].value === sorted[start].value) end += 1;
      const averageRank = (start + 1 + end) / 2;
      for (let index = start; index < end; index += 1) result[sorted[index].index] = averageRank;
      start = end;
    }
    return result;
  }

  function greatestCommonDivisor(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
  }

  function clockSeconds(raw) {
    if (!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(raw || "")) throw new Error("Use a duration like 05:30 (minutes:seconds) or 01:05:30.");
    const fields = raw.split(":").map(Number);
    if (fields.slice(1).some((field) => field >= 60)) throw new Error("Minutes and seconds after a colon must be under 60.");
    return fields.reduce((total, field) => total * 60 + field, 0);
  }

  function displayDuration(seconds) {
    const rounded = Math.round(seconds);
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor(rounded / 60) % 60;
    const remainder = String(rounded % 60).padStart(2, "0");
    return hours ? hours + ":" + String(minutes).padStart(2, "0") + ":" + remainder : minutes + ":" + remainder;
  }

  function wholeClock(raw) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw || "")) throw new Error("Use 24-hour HH:MM clock times.");
    const [hours, minutes] = raw.split(":").map(Number);
    return hours * 60 + minutes;
  }

  function hexColor(text) {
    if (!/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(text || "")) throw new Error("Enter hex colors like #7866cc or #abc.");
    const hex = text.length === 4 ? [...text.slice(1)].map((char) => char.repeat(2)).join("") : text.slice(1);
    return hex.match(/../g).map((channel) => parseInt(channel, 16));
  }

  function linear(channel) {
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  }

  function srgb(channel) {
    return channel <= .0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - .055;
  }

  function toHex(channels) {
    return "#" + channels.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("");
  }

  function imageTool(label, description, process) {
    return {
      label, category: "Images", description, requiresFile: true, acceptsFiles: true,
      async run(text, context) {
        const file = requireLocalFiles(context, 1, "image")[0];
        const canvas = await loadImageCanvas(file);
        if (canvas.width * canvas.height > 16_000_000) throw new Error("Keep this image at or below 16 megapixels.");
        return process(text, file, canvas, canvas.getContext("2d", { willReadFrequently: true }));
      }
    };
  }

  Object.assign(tools, {
    "pxb-weighted-average": {
      label: "Weighted average", category: "Data",
      description: "Average values by their relative importance. Enter one value,weight pair per line, such as 90,2 and 75,1.",
      run(text) {
        const samples = pairs(text);
        if (samples.some(([, weight]) => weight < 0)) throw new Error("Weights must be nonnegative.");
        const weights = sum(samples.map(([, weight]) => weight));
        if (weights === 0) throw new Error("At least one weight must be positive.");
        const average = sum(samples.map(([value, weight]) => value * (weight / weights)));
        return report("Calculated the weighted average.", "Weighted average: " + fmt(average) + "\nTotal weight: " + fmt(weights));
      }
    },
    "pxb-standard-deviation": {
      label: "Standard deviation", category: "Data",
      description: "Measure spread using population and sample standard deviation and variance. Enter numbers separated by commas.",
      run(text) {
        const data = values(text, 2);
        const center = mean(data);
        const squared = sum(data.map((value) => (value - center) ** 2));
        const population = squared / data.length;
        const sample = squared / (data.length - 1);
        return report("Measured spread around the mean.", [
          "Population deviation: " + fmt(Math.sqrt(population)), "Sample deviation: " + fmt(Math.sqrt(sample)),
          "Population variance: " + fmt(population), "Sample variance: " + fmt(sample)
        ].join("\n"));
      }
    },
    "pxb-data-percentiles": {
      label: "Find data percentiles", category: "Data",
      description: "Find values at the 10th, 25th, 50th, 75th, and 90th percentiles using linear interpolation. Enter a list of numbers.",
      run(text) {
        const sorted = values(text, 2).sort((a, b) => a - b);
        const output = [10, 25, 50, 75, 90].map((level) => "P" + level + ": " + fmt(percentile(sorted, level / 100)));
        return report("Calculated five percentiles.", output.join("\n"));
      }
    },
    "pxb-straight-line-fit": {
      label: "Fit a straight trend line", category: "Data",
      description: "Fit y = mx + b with ordinary least squares. Enter one x,y pair per line, such as 1,3 and 2,5.",
      run(text) {
        const points = pairs(text, 2);
        const { xMean, yMean, xx, yy, xy } = moments(points);
        if (!xx) throw new Error("The x values must vary.");
        const slope = xy / xx;
        const intercept = yMean - slope * xMean;
        const rSquared = yy ? Math.min(1, (xy / Math.sqrt(xx) / Math.sqrt(yy)) ** 2) : 1;
        return report("Fitted a least-squares trend line.", "Slope: " + fmt(slope) + "\nIntercept: " + fmt(intercept) + "\nR²: " + fmt(rSquared));
      }
    },
    "pxb-rank-correlation": {
      label: "Spearman rank correlation", category: "Data",
      description: "Measure whether paired values tend to rise or fall together, using average ranks for ties. Enter one x,y pair per line.",
      run(text) {
        const points = pairs(text, 2);
        const xRank = rank(points.map(([x]) => x));
        const yRank = rank(points.map(([, y]) => y));
        const { xx, yy, xy } = moments(xRank.map((x, index) => [x, yRank[index]]));
        if (!xx || !yy) throw new Error("Both columns need at least two distinct values.");
        const rho = Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)));
        return report("Compared the ranks of the paired values.", "Spearman’s rho: " + fmt(rho) + "\nPairs: " + points.length);
      }
    },
    "pxb-moving-average": {
      label: "Smooth a moving average", category: "Data",
      description: "Average each consecutive window of a series. Enter window=3 on the first line and the sequence on the next line.",
      run(text) {
        const [command, ...body] = text.split(/\r?\n/);
        const sequence = values(body.join("\n"), 2);
        const windowSize = whole(options(command), "window", 2, sequence.length);
        let running = sum(sequence.slice(0, windowSize));
        const rows = ["end_position,moving_average", windowSize + "," + fmt(running / windowSize)];
        for (let index = windowSize; index < sequence.length; index += 1) {
          running += sequence[index] - sequence[index - windowSize];
          rows.push((index + 1) + "," + fmt(running / windowSize));
        }
        return report("Smoothed the series with a " + windowSize + "-point window.", rows.join("\n"), "moving-average.csv");
      }
    },
    "pxb-tukey-outliers": {
      label: "Find numeric outliers", category: "Data",
      description: "Flag values outside Tukey’s 1.5× interquartile range fences. Enter at least four numbers.",
      run(text) {
        const sorted = values(text, 4).sort((a, b) => a - b);
        const first = percentile(sorted, .25);
        const third = percentile(sorted, .75);
        const spread = third - first;
        const low = first - 1.5 * spread;
        const high = third + 1.5 * spread;
        const outliers = sorted.filter((value) => value < low || value > high);
        return report("Checked Tukey’s outlier fences.", "Fences: " + fmt(low) + " to " + fmt(high) + "\nOutliers: " + (outliers.map(fmt).join(", ") || "None"));
      }
    },
    "pxb-geometric-average": {
      label: "Geometric average", category: "Data",
      description: "Average multiplicative ratios, such as 1.10, 0.95, 1.20. All values must be positive.",
      run(text) {
        const data = values(text);
        if (data.some((value) => value <= 0)) throw new Error("The geometric average requires positive values.");
        const average = Math.exp(mean(data.map(Math.log)));
        return report("Calculated the geometric average.", "Geometric average: " + fmt(average));
      }
    },
    "pxb-integer-allocation": {
      label: "Allocate whole units by weight", category: "Planning",
      description: "Divide a whole number of units proportionally by largest remainders. Enter total=12, then one label | weight per line.",
      run(text) {
        const [command, ...lines] = text.trim().split(/\r?\n/);
        const total = whole(options(command), "total", 0, 1_000_000);
        const entries = weightedItems(lines);
        const weight = sum(entries.map((entry) => entry.weight));
        const parts = entries.map((entry) => {
          const share = entry.weight / weight * total;
          const units = Math.floor(share);
          return { name: entry.name, units, remainder: share - units };
        });
        const left = total - sum(parts.map((part) => part.units));
        const ordered = [...parts].sort((a, b) => b.remainder - a.remainder);
        for (let index = 0; index < left; index += 1) ordered[index].units += 1;
        return report("Allocated " + total + " whole units.", parts.map((part) => part.name + ": " + part.units).join("\n"));
      }
    },
    "pxb-weighted-choice": {
      label: "Pick a weighted random choice", category: "Utilities",
      description: "Pick one item with odds based on its weight. Enter one label | weight per line.",
      run(text) {
        const items = weightedItems(text.split(/\r?\n/));
        const positive = items.filter((item) => item.weight > 0);
        const total = sum(positive.map((item) => item.weight));
        let roll = Math.random() * total;
        const winner = positive.find((item) => (roll -= item.weight) < 0) || positive.at(-1);
        return report("Picked one weighted choice.", winner.name + "\nChance: " + fmt(winner.weight / total * 100) + "%");
      }
    },
    "pxb-gcd-lcm": {
      label: "Greatest common divisor and least common multiple", category: "Education",
      description: "Find the GCD and LCM of two positive whole numbers, such as 84, 126.",
      run(text) {
        const [first, second] = values(text, 2, 2);
        if (![first, second].every((value) => Number.isSafeInteger(value) && value > 0)) throw new Error("Use positive whole numbers within the safe integer range.");
        const a = BigInt(first);
        const b = BigInt(second);
        const gcd = greatestCommonDivisor(a, b);
        return report("Found the common divisor and multiple.", "GCD: " + gcd + "\nLCM: " + (a / gcd * b));
      }
    },
    "pxb-prime-factors": {
      label: "Break a number into prime factors", category: "Education",
      description: "Express a whole number from 2 to one trillion as a product of prime factors.",
      run(text) {
        let [remaining] = values(text, 1, 1);
        if (!Number.isInteger(remaining) || remaining < 2 || remaining > 1e12) throw new Error("Enter a whole number from 2 to 1,000,000,000,000.");
        const input = remaining;
        const factors = [];
        for (let candidate = 2; candidate * candidate <= remaining; candidate += candidate === 2 ? 1 : 2) {
          while (remaining % candidate === 0) {
            factors.push(candidate);
            remaining /= candidate;
          }
        }
        if (remaining > 1) factors.push(remaining);
        return report(factors.length === 1 ? "This number is prime." : "Found the prime factors.", input + " = " + factors.join(" × "));
      }
    },
    "pxb-quadratic-roots": {
      label: "Solve a quadratic equation", category: "Education",
      description: "Solve ax² + bx + c = 0. Enter a, b, c, such as 1, -3, 2.",
      run(text) {
        const [a, b, c] = values(text, 3, 3);
        if (a === 0) throw new Error("The coefficient a must be nonzero.");
        const discriminant = b ** 2 - 4 * a * c;
        const center = -b / (2 * a);
        if (discriminant < 0) {
          const imaginary = Math.sqrt(-discriminant) / Math.abs(2 * a);
          return report("Found a pair of complex roots.", "x = " + fmt(center) + " ± " + fmt(imaginary) + "i");
        }
        if (discriminant === 0) return report("Found a repeated root.", "x = " + fmt(center));
        const stable = -.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(discriminant));
        const roots = [stable / a, c / stable].sort((first, second) => first - second);
        return report("Found two real roots.", "x₁ = " + fmt(roots[0]) + "\nx₂ = " + fmt(roots[1]));
      }
    },
    "pxb-triangle-measurements": {
      label: "Triangle area from three sides", category: "Education",
      description: "Find a triangle’s area and perimeter from three side lengths in the same unit.",
      run(text) {
        const [a, b, c] = values(text, 3, 3).sort((first, second) => second - first);
        if (c <= 0 || c <= a - b) throw new Error("The side lengths must form a nondegenerate triangle.");
        const area = Math.sqrt((a + (b + c)) * (c - (a - b)) * (c + (a - b)) * (a + (b - c))) / 4;
        return report("Measured the triangle.", "Area: " + fmt(area) + " square units\nPerimeter: " + fmt(a + b + c) + " units");
      }
    },
    "pxb-circle-measurements": {
      label: "Measure a circle", category: "Education",
      description: "Find diameter, circumference, and area from radius=5.",
      run(text) {
        const radius = readNumber(options(text), "radius", 1e-12, 1e12);
        return report("Measured the circle.", "Diameter: " + fmt(2 * radius) + "\nCircumference: " + fmt(2 * Math.PI * radius) + "\nArea: " + fmt(Math.PI * radius ** 2));
      }
    },
    "pxb-coordinate-geometry": {
      label: "Distance and midpoint of two coordinates", category: "Education",
      description: "Enter x₁, y₁, x₂, y₂ to find straight-line distance, midpoint, and slope in a flat coordinate plane.",
      run(text) {
        const [x1, y1, x2, y2] = values(text, 4, 4);
        const slope = x2 === x1 ? "undefined" : fmt((y2 - y1) / (x2 - x1));
        return report("Measured the line segment.", "Distance: " + fmt(Math.hypot(x2 - x1, y2 - y1)) + "\nMidpoint: (" + fmt((x1 + x2) / 2) + ", " + fmt((y1 + y2) / 2) + ")\nSlope: " + slope);
      }
    },
    "pxb-cylinder-capacity": {
      label: "Cylinder volume and capacity", category: "Education",
      description: "Enter inside diameter and height in centimeters, such as diameter=40 height=75.",
      run(text) {
        const fields = options(text);
        const diameter = readNumber(fields, "diameter", .001, 1_000_000);
        const height = readNumber(fields, "height", .001, 1_000_000);
        const volume = Math.PI * (diameter / 2) ** 2 * height;
        return report("Calculated full cylindrical capacity.", fmt(volume) + " cm³\n" + fmt(volume / 1000) + " liters");
      }
    },
    "pxb-screen-density": {
      label: "Find display pixel density", category: "Design",
      description: "Enter horizontal and vertical pixel counts plus screen diagonal in inches, such as width=1920 height=1080 diagonal=24.",
      run(text) {
        const fields = options(text);
        const width = whole(fields, "width", 1, 100_000);
        const height = whole(fields, "height", 1, 100_000);
        const diagonal = readNumber(fields, "diagonal", .01, 10_000);
        const ppi = Math.hypot(width, height) / diagonal;
        return report("Calculated screen pixel density.", fmt(ppi) + " PPI\nPixel pitch: " + fmt(25.4 / ppi) + " mm");
      }
    },
    "pxb-print-dimensions": {
      label: "Find print dimensions from pixels", category: "Design",
      description: "Enter image pixels and target print density, such as width=2400 height=3000 ppi=300. Returns inches and centimeters.",
      run(text) {
        const fields = options(text);
        const width = whole(fields, "width", 1, 1_000_000);
        const height = whole(fields, "height", 1, 1_000_000);
        const ppi = readNumber(fields, "ppi", 1, 20_000);
        return report("Calculated physical print dimensions.", fmt(width / ppi) + " × " + fmt(height / ppi) + " in\n" + fmt(width / ppi * 2.54) + " × " + fmt(height / ppi * 2.54) + " cm");
      }
    },
    "pxb-map-scale-distance": {
      label: "Measure distance from a map scale", category: "Utilities",
      description: "Enter a measured paper length in centimeters and a scale denominator, such as cm=3.2 scale=25000.",
      run(text) {
        const fields = options(text);
        const distance = readNumber(fields, "cm", 0, 1_000_000);
        const scale = readNumber(fields, "scale", 1, 1e12);
        const meters = distance * scale / 100;
        return report("Converted the measured map distance.", fmt(meters) + " m\n" + fmt(meters / 1000) + " km");
      }
    },
    "pxb-running-splits": {
      label: "Plan running splits", category: "Planning",
      description: "Set race distance in kilometers, target duration, and split length. Example km=10 time=52:00 split=1.",
      run(text) {
        const fields = options(text);
        const distance = readNumber(fields, "km", .01, 1000);
        const targetTime = clockSeconds(fields.time);
        if (!targetTime) throw new Error("Enter a positive target duration.");
        const split = readNumber(fields, "split", .01, 1000, 1);
        const fullSplits = ceilCount(distance / split);
        if (fullSplits > 200) throw new Error("Use a larger split length to keep the table under 200 rows.");
        const rows = ["Average pace: " + displayDuration(targetTime / distance) + "/km"];
        for (let index = 1; index <= fullSplits; index += 1) {
          const mark = Math.min(index * split, distance);
          rows.push(fmt(mark) + " km · " + displayDuration(mark / distance * targetTime));
        }
        return report("Planned even running splits.", rows.join("\n"));
      }
    },
    "pxb-fuel-use": {
      label: "Estimate fuel used on a trip", category: "Utilities",
      description: "Enter trip kilometers and consumption in liters per 100 km. Optionally add price per liter. Example km=380 usage=7.8 price=1.60.",
      run(text) {
        const fields = options(text);
        const distance = readNumber(fields, "km", 0, 1e7);
        const usage = readNumber(fields, "usage", 0, 1000);
        const liters = distance * usage / 100;
        const price = fields.price === undefined ? null : readNumber(fields, "price", 0, 1e5);
        return report("Estimated trip fuel consumption.", "Fuel: " + fmt(liters) + " L" + (price === null ? "" : "\nEstimated fuel cost: " + (liters * price).toFixed(2)));
      }
    },
    "pxb-energy-cost": {
      label: "Estimate appliance energy use", category: "Utilities",
      description: "Enter appliance watts, hours used per day, and number of days. Optional cost per kWh. Example watts=120 hours=5 days=30 rate=0.18.",
      run(text) {
        const fields = options(text);
        const watts = readNumber(fields, "watts", 0, 1e7);
        const hours = readNumber(fields, "hours", 0, 24);
        const days = readNumber(fields, "days", 0, 10000, 30);
        const energy = watts * hours * days / 1000;
        const rate = fields.rate === undefined ? null : readNumber(fields, "rate", 0, 1e5);
        return report("Estimated electricity use.", "Energy: " + fmt(energy) + " kWh" + (rate === null ? "" : "\nEstimated cost: " + (energy * rate).toFixed(2)));
      }
    },
    "pxb-paint-coverage": {
      label: "Estimate paint coverage", category: "Planning",
      description: "Set wall area in square meters, coats, and label coverage in square meters per liter. Example area=36 coats=2 coverage=10.",
      run(text) {
        const fields = options(text);
        const area = readNumber(fields, "area", .01, 1e7);
        const coats = whole(fields, "coats", 1, 20);
        const coverage = readNumber(fields, "coverage", .01, 1000);
        return report("Estimated paint for the specified area.", "Total coverage needed: " + fmt(area * coats) + " m²\nPaint: " + fmt(area * coats / coverage) + " L");
      }
    },
    "pxb-flooring-tiles": {
      label: "Estimate rectangular floor tiles", category: "Planning",
      description: "Estimate tiles for an aligned single-room grid without reusing cut-offs. Example width=4 length=5 tilewidth=.6 tilelength=.4 waste=10. Use one unit throughout.",
      run(text) {
        const fields = options(text);
        const width = readNumber(fields, "width", .0001, 1e5);
        const length = readNumber(fields, "length", .0001, 1e5);
        const tileWidth = readNumber(fields, "tilewidth", .0001, 1e5);
        const tileLength = readNumber(fields, "tilelength", .0001, 1e5);
        const waste = readNumber(fields, "waste", 0, 100, 10);
        const fit = (across, along) => ceilCount(width / across) * ceilCount(length / along);
        const normal = fit(tileWidth, tileLength);
        const rotated = fit(tileLength, tileWidth);
        const tiles = Math.min(normal, rotated);
        const purchase = ceilCount(tiles * (1 + waste / 100));
        if (Math.max(normal, rotated, purchase) > 1e9) throw new Error("Use dimensions that yield one billion tiles or fewer.");
        return report("Estimated the aligned tile layout.", "Standard orientation: " + normal + "\nRotated orientation: " + rotated + "\nBest layout plus " + fmt(waste) + "%: " + purchase + " tiles");
      }
    },
    "pxb-timesheet-total": {
      label: "Total timesheet shifts", category: "Planning",
      description: "Enter one clock-in, clock-out, and optional break minutes per line, using 24-hour times. Example 09:15,17:30,30. Supports overnight shifts.",
      run(text) {
        const lines = text.trim().split(/\r?\n/).filter((line) => line.trim());
        if (!lines.length || lines.length > 366) throw new Error("Enter one to 366 shifts.");
        let total = 0;
        const rows = lines.map((line, index) => {
          const [begin, end, breaks = "0", ...extra] = line.trim().split(/[\s,;]+/);
          if (extra.length) throw new Error("Enter start, end, and optional break minutes for each shift.");
          const gross = (wholeClock(end) - wholeClock(begin) + 1440) % 1440;
          const net = gross - decimal(breaks, "break minutes");
          if (net < 0 || net > gross) throw new Error("Break minutes must be between zero and the shift’s duration.");
          total += net;
          return "Shift " + (index + 1) + ": " + displayDuration(net * 60);
        });
        rows.push("Total: " + displayDuration(total * 60) + " (" + fmt(total / 60) + " hours)");
        return report("Totaled worked time after breaks.", rows.join("\n"));
      }
    },
    "pxb-nth-weekday": {
      label: "Find the nth weekday of a month", category: "Planning",
      description: "Find an occurrence such as the third Friday. Example month=2026-12 day=fri nth=3. Use nth=-1 for the last occurrence.",
      run(text) {
        const fields = options(text);
        const first = isoDate(fields.month + "-01");
        const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
        const weekday = days.indexOf(fields.day?.toLowerCase());
        if (weekday < 0) throw new Error("Choose day=sun, mon, tue, wed, thu, fri, or sat.");
        const occurrence = whole(fields, "nth", -1, 5);
        if (!occurrence) throw new Error("Choose nth=1 to 5 or nth=-1.");
        const year = first.getUTCFullYear();
        const month = first.getUTCMonth();
        const last = new Date(first);
        last.setUTCMonth(month + 1, 0);
        const result = new Date(first);
        if (occurrence < 0) result.setUTCDate(last.getUTCDate() - (last.getUTCDay() - weekday + 7) % 7);
        else result.setUTCDate(1 + (weekday - first.getUTCDay() + 7) % 7 + 7 * (occurrence - 1));
        if (result.getUTCMonth() !== month || result.getUTCFullYear() !== year) throw new Error("There is no matching occurrence in that month.");
        return report("Found the weekday occurrence.", result.toISOString().slice(0, 10));
      }
    },
    "pxb-date-series": {
      label: "Generate an evenly spaced date series", category: "Planning",
      description: "Build a CSV of dates at regular calendar-day intervals. Example start=2026-12-01 step=7 count=12.",
      run(text) {
        const fields = options(text);
        const start = isoDate(fields.start).getTime();
        const step = whole(fields, "step", 1, 3660);
        const count = whole(fields, "count", 1, 1000);
        const end = new Date(start + (count - 1) * step * dayMilliseconds);
        if (end.getUTCFullYear() > 9999) throw new Error("The series extends past the supported calendar range.");
        const dates = Array.from({ length: count }, (_, index) => new Date(start + index * step * dayMilliseconds).toISOString().slice(0, 10));
        return report("Generated " + count + " calendar dates.", ["date", ...dates].join("\n"), "date-series.csv");
      }
    },
    "pxb-timelapse-planner": {
      label: "Plan time-lapse capture", category: "Media",
      description: "Plan a fixed interval between photos. Set real capture duration in seconds, desired clip seconds, and frame rate. Example capture=1800 clip=20 fps=30.",
      run(text) {
        const fields = options(text);
        const capture = readNumber(fields, "capture", .01, 31_536_000);
        const clip = readNumber(fields, "clip", .01, 86400);
        const fps = readNumber(fields, "fps", 1, 1000);
        const shots = ceilCount(clip * fps);
        if (shots < 2) throw new Error("Choose a clip duration long enough for at least two frames.");
        return report("Calculated a time-lapse capture interval.", "Shots: " + shots + "\nSeconds between first and last shot: " + fmt(capture) + "\nInterval: " + fmt(capture / (shots - 1)) + " s");
      }
    },
    "pxb-frame-duration": {
      label: "Convert video frames to runtime", category: "Media",
      description: "Find playback duration from a frame count and frame rate. Example frames=1440 fps=24.",
      run(text) {
        const fields = options(text);
        const frames = whole(fields, "frames", 0, 1e9);
        const fps = readNumber(fields, "fps", .001, 10000);
        const seconds = frames / fps;
        return report("Calculated video playback time.", "Seconds: " + fmt(seconds) + "\nApproximate runtime: " + displayDuration(seconds));
      }
    },
    "pxb-audio-db-ratio": {
      label: "Convert audio decibels and gain ratios", category: "Media",
      description: "Convert amplitude gain with 20×log10. Enter db=-6 or ratio=0.5.",
      run(text) {
        const fields = options(text);
        if (fields.db !== undefined && fields.ratio !== undefined) throw new Error("Enter either db= or ratio=.");
        if (fields.db !== undefined) {
          const db = readNumber(fields, "db", -300, 300);
          return report("Converted decibels to amplitude gain.", "Amplitude ratio: " + fmt(10 ** (db / 20)));
        }
        const ratio = readNumber(fields, "ratio", 1e-15, 1e15);
        return report("Converted amplitude gain to decibels.", "Gain: " + fmt(20 * Math.log10(ratio)) + " dB");
      }
    },
    "pxb-nearest-musical-note": {
      label: "Find the nearest musical note", category: "Media",
      description: "Enter a frequency such as hz=445 to find the nearest equal-tempered note and tuning difference. Optional reference=440.",
      run(text) {
        const fields = options(text);
        const frequency = readNumber(fields, "hz", 1, 24000);
        const reference = readNumber(fields, "reference", 400, 480, 440);
        const estimate = 69 + 12 * Math.log2(frequency / reference);
        const midi = Math.round(estimate);
        const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
        const note = names[(midi % 12 + 12) % 12] + (Math.floor(midi / 12) - 1);
        const cents = (estimate - midi) * 100;
        return report("Found the nearest chromatic pitch.", note + "\nTuning difference: " + (cents > 0 ? "+" : "") + fmt(cents) + " cents");
      }
    },
    "pxb-tempo-delay": {
      label: "Find tempo-synced delay times", category: "Media",
      description: "Set bpm=120 to get quarter, eighth, sixteenth, dotted-eighth, and eighth-triplet delay times in milliseconds.",
      run(text) {
        const tempo = readNumber(options(text), "bpm", 1, 1000);
        const beat = 60_000 / tempo;
        const notes = [["Quarter", 1], ["Eighth", .5], ["Sixteenth", .25], ["Dotted eighth", .75], ["Eighth triplet", 1 / 3]];
        return report("Calculated song-synced delay times.", notes.map(([name, beats]) => name + ": " + fmt(beats * beat) + " ms").join("\n"));
      }
    },
    "pxb-linear-color-mix": {
      label: "Mix two colors in linear light", category: "Design",
      description: "Blend two hex colors as light with percent=50 specifying the amount of the second. Example #ff6600 #3355ff percent=30.",
      run(text) {
        const colors = text.match(/#[0-9a-f]+\b/gi) || [];
        if (colors.length !== 2) throw new Error("Enter exactly two hex colors.");
        const [first, second] = colors.map(hexColor);
        const share = readNumber(options(text), "percent", 0, 100, 50) / 100;
        const mixed = first.map((channel, index) => srgb(linear(channel / 255) * (1 - share) + linear(second[index] / 255) * share) * 255);
        return report("Mixed the two colors using linear-light channels.", toHex(mixed));
      }
    },
    "pxb-css-clip-polygon": {
      label: "Build a CSS clip polygon", category: "Design",
      description: "Draw a CSS clip path from three or more x,y percentage pairs. Example 50,0 | 100,100 | 0,100. Enter points in boundary order.",
      run(text) {
        const points = pairs(text.replace(/\|/g, "\n"), 3);
        if (points.length > 50 || points.flat().some((position) => position < 0 || position > 100)) throw new Error("Enter up to 50 points with coordinates from 0 to 100.");
        const output = "clip-path: polygon(" + points.map(([x, y]) => fmt(x) + "% " + fmt(y) + "%").join(", ") + ");";
        return report("Built a CSS polygon path.", output, "clip-polygon.css");
      }
    },
    "pxb-css-easing-sampler": {
      label: "Sample a cubic Bézier easing curve", category: "Design",
      description: "Enter CSS control points x1,y1,x2,y2, such as .25,.1,.25,1. Returns eased values at ten percent steps.",
      run(text) {
        const [x1, y1, x2, y2] = values(text, 4, 4);
        if ([x1, x2].some((x) => x < 0 || x > 1) || [y1, y2].some((y) => Math.abs(y) > 100)) throw new Error("CSS x controls must be 0–1. Keep y controls between −100 and 100.");
        const curve = (first, second, t) => 3 * (1 - t) ** 2 * t * first + 3 * (1 - t) * t ** 2 * second + t ** 3;
        const rows = ["input,eased_output", "0,0"];
        for (let step = 1; step < 10; step += 1) {
          const input = step / 10;
          let lower = 0, upper = 1;
          for (let iteration = 0; iteration < 28; iteration += 1) {
            const guess = (lower + upper) / 2;
            if (curve(x1, x2, guess) < input) lower = guess;
            else upper = guess;
          }
          rows.push(input + "," + Number(curve(y1, y2, (lower + upper) / 2).toFixed(6)));
        }
        rows.push("1,1");
        return report("Sampled input progress against the easing curve.", rows.join("\n"), "easing-samples.csv");
      }
    },
    "pxb-css-fluid-property": {
      label: "Build a responsive CSS clamp", category: "Design",
      description: "Generate a fluid CSS property in pixels between two viewport widths. Example property=padding min=12 max=32 from=360 to=1280.",
      run(text) {
        const fields = options(text);
        const property = fields.property || "padding";
        if (!/^(?:--)?[a-z][a-z0-9-]{0,50}$/i.test(property)) throw new Error("Enter a CSS property name such as padding or --gap.");
        const min = readNumber(fields, "min", 0, 10_000);
        const max = readNumber(fields, "max", min, 10_000);
        const from = readNumber(fields, "from", 1, 20_000);
        const to = readNumber(fields, "to", 1, 20_000);
        if (to <= from) throw new Error("The upper viewport width needs to exceed the lower width.");
        const slope = (max - min) / (to - from);
        const intercept = min - slope * from;
        const term = fmt(100 * slope) + "vw " + (intercept < 0 ? "- " : "+ ") + fmt(Math.abs(intercept)) + "px";
        const output = property + ": clamp(" + fmt(min) + "px, " + term + ", " + fmt(max) + "px);";
        return report("Built a fluid CSS declaration.", output, "responsive-clamp.css");
      }
    },
    "pxb-css-focus-ring": {
      label: "Build a keyboard focus ring", category: "Accessibility",
      description: "Generate a focus-visible outline and an optional second color for contrast. Example color=#3947ce width=2 offset=3 halo=#ffffff.",
      run(text) {
        const fields = options(text);
        const color = toHex(hexColor(fields.color || "#3947ce"));
        const width = readNumber(fields, "width", 1, 12, 2);
        const offset = readNumber(fields, "offset", 0, 12, 3);
        const extra = fields.halo ? "\n  box-shadow: 0 0 0 " + fmt(offset + width + 1) + "px " + toHex(hexColor(fields.halo)) + ";" : "";
        const output = ":focus-visible {\n  outline: " + fmt(width) + "px solid " + color + ";\n  outline-offset: " + fmt(offset) + "px;" + extra + "\n}";
        return report("Built a CSS keyboard focus style.", output, "focus-ring.css");
      }
    },
    "pxb-image-wrap-offset": imageTool(
      "Offset an image with wraparound", "Attach an image. Shift pixels by x=16 y=-8 while wrapping the edges, useful for inspecting seamless tiles.",
      (text, file, canvas, context) => {
        const fields = options(text);
        const width = canvas.width, height = canvas.height;
        const x = whole(fields, "x", -100000, 100000, 0);
        const y = whole(fields, "y", -100000, 100000, 0);
        if (!x && !y) throw new Error("Enter a nonzero x or y offset.");
        const dx = (x % width + width) % width;
        const dy = (y % height + height) % height;
        const copy = document.createElement("canvas");
        copy.width = width;
        copy.height = height;
        copy.getContext("2d").drawImage(canvas, 0, 0);
        context.clearRect(0, 0, width, height);
        for (const left of [dx, dx - width]) {
          for (const top of [dy, dy - height]) context.drawImage(copy, left, top);
        }
        return imageFileResult(file, canvas, "Offset the image with wraparound.");
      }
    ),
    "pxb-image-isolate-channel": imageTool(
      "Isolate an RGB image channel", "Attach an image and enter channel=red, green, or blue to view that channel as grayscale while preserving alpha.",
      (text, file, canvas, context) => {
        const channel = ["red", "green", "blue"].indexOf(options(text).channel?.toLowerCase());
        if (channel < 0) throw new Error("Choose channel=red, channel=green, or channel=blue.");
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        for (let offset = 0; offset < image.data.length; offset += 4) {
          const value = image.data[offset + channel];
          image.data[offset] = image.data[offset + 1] = image.data[offset + 2] = value;
        }
        context.putImageData(image, 0, 0);
        return imageFileResult(file, canvas, "Isolated the selected image channel.");
      }
    ),
    "pxb-image-gamma-curve": imageTool(
      "Adjust image gamma", "Attach an image and set gamma=1.4. Values above 1 lighten midtones while maintaining black and white points.",
      (text, file, canvas, context) => {
        const gamma = readNumber(options(text), "gamma", .1, 10);
        const table = Uint8ClampedArray.from({ length: 256 }, (_, value) => 255 * (value / 255) ** (1 / gamma));
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        for (let offset = 0; offset < image.data.length; offset += 4) {
          for (let channel = 0; channel < 3; channel += 1) image.data[offset + channel] = table[image.data[offset + channel]];
        }
        context.putImageData(image, 0, 0);
        return imageFileResult(file, canvas, "Applied a midtone gamma curve.");
      }
    ),
    "pxb-image-sample-coordinate": imageTool(
      "Sample a pixel at an image coordinate", "Attach an image and set zero-based x and y from the top-left corner. Example x=12 y=16.",
      (text, _file, canvas, context) => {
        const fields = options(text);
        const x = whole(fields, "x", 0, canvas.width - 1);
        const y = whole(fields, "y", 0, canvas.height - 1);
        const [red, green, blue, alpha] = context.getImageData(x, y, 1, 1).data;
        return report("Read the pixel at (" + x + ", " + y + ").", "Hex RGBA: " + toHex([red, green, blue, alpha]) + "\nRGBA bytes: " + [red, green, blue, alpha].join(", "));
      }
    )
  });

  function weightedItems(lines) {
    const filled = lines.map((line) => line.trim()).filter(Boolean);
    if (!filled.length || filled.length > 1000) throw new Error("Enter one to 1,000 label | weight rows.");
    const entries = filled.map((line) => {
      const separator = line.lastIndexOf("|");
      if (separator < 1) throw new Error("Separate each label from its weight with |.");
      const name = line.slice(0, separator).trim();
      const weight = decimal(line.slice(separator + 1).trim(), "weight");
      if (!name || weight < 0) throw new Error("Every row needs a label and a nonnegative weight.");
      return { name, weight };
    });
    if (!entries.some((entry) => entry.weight > 0)) throw new Error("At least one weight must be positive.");
    return entries;
  }
})();
