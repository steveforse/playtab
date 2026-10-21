#!/usr/bin/env ruby
# frozen_string_literal: true

# Writes a fixed random sample of a staged manifest as a smaller manifest in
# the same folder, so the evaluator can read the truth files beside it.
#
# Usage: ruby script/sample_pdf_pairs.rb --manifest PATH --sample N --seed S --output PATH
#          [--exclude OTHER_MANIFEST]   (ids in OTHER_MANIFEST are never picked)

require "json"
require "optparse"
require "pathname"

options = { manifest: nil, sample: nil, seed: 1, output: nil, exclude: nil }
OptionParser.new do |opts|
  opts.banner = "Usage: ruby script/sample_pdf_pairs.rb --manifest PATH --sample N --seed S --output PATH"
  opts.on("--manifest PATH") { |v| options[:manifest] = Pathname(v) }
  opts.on("--sample N", Integer) { |v| options[:sample] = v }
  opts.on("--seed S", Integer) { |v| options[:seed] = v }
  opts.on("--output PATH") { |v| options[:output] = Pathname(v) }
  opts.on("--exclude PATH") { |v| options[:exclude] = Pathname(v) }
end.parse!

%i[manifest sample output].each do |key|
  abort "missing --#{key}" if options[key].nil?
end

entries = JSON.parse(options[:manifest].read)
excluded = options[:exclude] ? JSON.parse(options[:exclude].read).map { |entry| entry["id"] } : []
pool = entries.reject { |entry| excluded.include?(entry["id"]) }
sample = pool.shuffle(random: Random.new(options[:seed])).first(options[:sample])
sample = sample.sort_by { |entry| entry["id"] }
options[:output].write(JSON.pretty_generate(sample) + "\n")
puts "wrote #{sample.size} of #{pool.size} eligible entries to #{options[:output]}"
