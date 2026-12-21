import ast
import math
import operator

OPERATIONS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
              ast.Div: operator.truediv, ast.Mod: operator.mod, ast.FloorDiv: operator.floordiv,
              ast.Pow: operator.pow}


def evaluate(node):
    if isinstance(node, ast.Constant) and type(node.value) in (float, int):
        value = node.value
    elif isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        value = evaluate(node.operand)
        if isinstance(node.op, ast.USub):
            value = -value
    elif isinstance(node, ast.BinOp) and type(node.op) in OPERATIONS:
        left, right = evaluate(node.left), evaluate(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 100:
            raise ValueError
        value = OPERATIONS[type(node.op)](left, right)
    else:
        raise ValueError
    if isinstance(value, complex) or abs(value) > 1e100 or not math.isfinite(value):
        raise ValueError
    return value


def calculator_tool(expression: str) -> str:
    try:
        if len(expression) > 256:
            raise ValueError
        return str(evaluate(ast.parse(expression.strip(), mode="eval").body))
    except (SyntaxError, ValueError, ArithmeticError, RecursionError):
        return "Invalid or unsupported expression"
