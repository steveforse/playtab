require "json"
require "fileutils"

# Profiling uses a single process so every test appears in one report. Minitest's
# result time includes setup and teardown as well as the test body.
module TestTimingReporter
  RESULTS = []

  def run
    result = super
    state = if result.skipped?
      "skipped"
    elsif result.passed?
      "passed"
    else
      "failed"
    end
    TestTimingReporter::RESULTS << {
      file: self.class.name,
      name: name,
      duration: result.time * 1000,
      state: state
    }
    result
  end
end

Minitest::Test.prepend(TestTimingReporter)
Minitest.after_run do
  output = ENV.fetch("PLAYTAB_TEST_PROFILE")
  files = TestTimingReporter::RESULTS.group_by { |result| result[:file] }.map do |file, tests|
    { file: file, duration: tests.sum { |test| test[:duration] }, tests: tests }
  end
  FileUtils.mkdir_p(File.dirname(output))
  File.write(output, JSON.pretty_generate(files: files))
end
