Feature: Exchange answers with an agent
  Scenario: PL-1: Answer offline
    Given a worksheet with text, choice and explanation fields
    When I submit in a browser without clipboard access
    Then I can select or download the answers as JSON

  Scenario: PL-1: Return answers through a pipe
    Given an agent pipes a worksheet to paperloop --stdin --wait
    When I submit the worksheet
    Then the agent receives one JSON result on stdout
    And the local listener closes
